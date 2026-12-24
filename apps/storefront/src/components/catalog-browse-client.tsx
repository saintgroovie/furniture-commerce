"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from "react"
import { ProductCard } from "@/components/product-card"
import { PromotionCard } from "@/components/promotion-card"
import { CatalogFilterControls } from "@/components/catalog-filter-controls"
import { CopyLines } from "@/components/copy-lines"
import { HomeImg } from "@/components/home/home-img"
import type { PromotionSlotPayload } from "@/lib/api/promotion-slot"
import type { CatalogBrowseSnapshot } from "@/lib/catalog-browse-snapshot"
import { shouldShowPromotionWindow } from "@/lib/promotion-window-placement"
import { buildCatalogHref } from "@/lib/catalog-filter-params"
import type { CatalogFilterState } from "@/lib/catalog-filters"
import { actions, promotionCopy } from "@/lib/woodright-copy"
import { catalogCardAtfFlags } from "@/lib/catalog-atf"

export type CatalogBrowseCopy = {
  emptyFilteredTitle: string
  emptyFilteredBody: string[]
}

type Props = {
  basePath: "/catalog" | "/kids/catalog"
  initialState: CatalogFilterState
  snapshot: CatalogBrowseSnapshot
  showBespokeCta?: boolean
  emptyCopy: CatalogBrowseCopy
  emptySecondaryHref?: string
  emptySecondaryLabel?: string
  promotionSlot?: PromotionSlotPayload | null
}

// SSR and the first hydration pass agree on the light link markup.
// Later router commits already have their own complete set of card props.
const subscribe = () => () => {}
const clientReady = () => true
const serverReady = () => false

function Preview({ item, hydrated }: {
  item: CatalogBrowseSnapshot["tail"][number]
  hydrated: boolean
}) {
  // The user can focus a server link before React attaches its handlers.
  const [focused, setFocused] = useState(false)
  const rememberFocus = useCallback((node: HTMLDivElement | null) => {
    if (node?.contains(node.ownerDocument.activeElement)) setFocused(true)
  }, [])
  if (hydrated && !focused) {
    const { upgrade } = item
    return <ProductCard product={upgrade.product as never} displayGroup={upgrade.displayGroup} />
  }
  return (
    <div
      className="card product-card"
      ref={rememberFocus}
      data-catalog-preview=""
      onFocus={() => setFocused(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <div className="product-card-media-switcher">
        <Link href={item.href} prefetch={false} className="product-card-media-link card-link" aria-label={item.title}>
          {item.image ? (
            <HomeImg surface="CATALOG_CARD" className="card-img" src={item.image} alt="" loading="lazy" />
          ) : (
            <div className="card-img card-img-placeholder" aria-hidden="true" />
          )}
        </Link>
      </div>
      <div className="card-body">
        <Link href={item.href} prefetch={false} className="card-link">
          <div className="card-text-stack">
            <h3>{item.title}</h3>
            {item.price && <p className="price">{item.price}</p>}
          </div>
        </Link>
      </div>
    </div>
  )
}

export function CatalogBrowseClient({
  basePath,
  initialState,
  snapshot,
  showBespokeCta = false,
  emptyCopy,
  emptySecondaryHref,
  emptySecondaryLabel,
  promotionSlot = null,
}: Props) {
  const router = useRouter()
  const hydrated = useSyncExternalStore(subscribe, clientReady, serverReady)
  const poolStatus = hydrated || !snapshot.tail.length ? "full" : "atf"
  // The same router commit supplies facets, order, prices and card options.
  const displayEntries = useMemo(() => [
    ...snapshot.head,
    ...snapshot.tail,
  ], [snapshot])

  const onClientNavigate = useCallback(
    (next: CatalogFilterState) => {
      // A single router transaction also supersedes an in-flight selection
      // when the user immediately returns to the currently committed URL.
      router.push(buildCatalogHref(basePath, next), { scroll: false })
    },
    [basePath, router]
  )

  const promotionWindow = shouldShowPromotionWindow(promotionSlot, displayEntries.length) ? (
    <aside className="catalog-promo-sidebar" aria-label={promotionCopy.windowLabel}>
      <div className="catalog-promo-panel">
        <PromotionCard slot={promotionSlot} />
      </div>
    </aside>
  ) : null

  let grid: ReactNode
  if (displayEntries.length > 0) {
    grid = (
      <ul className="product-grid catalog-product-grid">
        {displayEntries.map((entry, index) => {
          if (!("product" in entry)) {
            return <li key={entry.id}><Preview item={entry} hydrated={hydrated} /></li>
          }
          const atf = catalogCardAtfFlags(index)
          return (
            <li key={String(entry.product.id)}>
              <ProductCard
                product={entry.product as never}
                displayGroup={entry.displayGroup}
                priorityHero={atf.priorityHero}
                atfHero={atf.atfHero}
              />
            </li>
          )
        })}
      </ul>
    )
  } else {
    grid = (
      <div className="status-message catalog-empty-state">
        <p style={{ fontWeight: 500 }}>{emptyCopy.emptyFilteredTitle}</p>
        <CopyLines lines={emptyCopy.emptyFilteredBody} />
        <div className="nav-links nav-links-center" style={{ marginTop: "1rem" }}>
          <Link href={basePath} scroll={false}>{actions.resetFilters}</Link>
          {emptySecondaryHref && emptySecondaryLabel ? (
            <Link href={emptySecondaryHref}>{emptySecondaryLabel}</Link>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div
      data-state={displayEntries.length ? "success" : "empty"}
      data-catalog-browse="client"
      data-catalog-pool={poolStatus}
    >
      <CatalogFilterControls
        basePath={basePath}
        state={initialState}
        facets={snapshot.facets}
        resultCount={displayEntries.length}
        showBespokeCta={showBespokeCta}
        onClientNavigate={onClientNavigate}
        sideRail={promotionWindow}
      >
        {grid}
      </CatalogFilterControls>
    </div>
  )
}
