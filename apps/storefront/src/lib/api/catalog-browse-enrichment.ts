import { fetchStoreCatalogProducts } from "./catalog-browse-pool-client"
import { toCatalogBrowseClientProducts } from "../catalog-browse-client-product"
import { scopeCatalogBrowsePool, type CatalogBrowsePoolScope } from "../catalog-browse-pool"

type State = "loading" | "error" | Record<string, unknown>[]
type Read = {
  state: State
  controller: AbortController
  listeners: Set<() => void>
  release?: ReturnType<typeof setTimeout>
}

// Browser subscriptions only. A search-param remount may join the same read.
// Never keep raw DTOs, share across scopes or let an older read replace a new one.
const reads = new Map<string, Read>()

export function catalogEnrichment(
  scope: CatalogBrowsePoolScope,
  kidsIds: string[],
  revision: string | null
) {
  const key = scope + ":" + revision
  function subscribe(notify: () => void) {
    if (!revision) return () => {}
    let read = reads.get(key)
    if (!read) {
      const current: Read = { state: "loading", controller: new AbortController(), listeners: new Set() }
      read = current
      reads.set(key, current)
      const finish = (state: State) => {
        if (reads.get(key) !== current || current.controller.signal.aborted) return
        current.state = state
        current.listeners.forEach(listener => listener())
      }
      void fetchStoreCatalogProducts(current.controller.signal)
        .then(async raw => {
          const products = toCatalogBrowseClientProducts(scopeCatalogBrowsePool(raw, scope, kidsIds))
          const bytes = new TextEncoder().encode(JSON.stringify(products))
          const digest = await crypto.subtle.digest("SHA-256", bytes)
          const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("")
          // A partial or newer read cannot overwrite the server's complete list.
          finish(actual === revision ? products : "error")
        })
        .catch(() => finish("error"))
    }
    const active = read
    clearTimeout(active.release)
    active.listeners.add(notify)
    return () => {
      active.listeners.delete(notify)
      if (active.listeners.size) return
      active.release = setTimeout(() => {
        if (active.listeners.size || reads.get(key) !== active) return
        reads.delete(key)
        active.controller.abort()
      }, Array.isArray(active.state) ? 15_000 : 0)
    }
  }
  return {
    subscribe,
    snapshot: (): State => reads.get(key)?.state ?? "loading",
    server: (): State => "loading",
  }
}
