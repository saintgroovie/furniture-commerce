"use client"

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"
import { usePathname } from "next/navigation"
import { LoadingVisualStack } from "@/components/loading-visual"
import { systemCopy } from "@/lib/woodright-copy"
import { useSiteSectionTransition, type SiteSection } from "@/lib/use-site-section"

/** After commit the first screen owns one deadline, including fonts and decode. */
export const VEIL_IMAGE_WAIT_CAP_MS = 8000
export const VEIL_FADE_OUT_MS = 480
const SECTION_FLIP_MS = 550

type Recovery = "page" | "media" | null
type Phase = "idle" | "loading" | "settling" | "holding" | "closing"
const RouteVeilContext = createContext<() => void>(() => {})

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function onScreen(img: HTMLImageElement) {
  if (img.matches(
    '[data-slide][data-active="false"], [data-cycle][data-active="false"], .promotion-card-img:not(.is-active)'
  )) return false
  const r = img.getBoundingClientRect()
  if (!r.width || !r.height || r.right <= 0 || r.left >= window.innerWidth ||
      r.bottom <= 0 || r.top >= window.innerHeight) return false
  // Some real heroes start at opacity:0 until their load handler runs.
  // Conversely, hidden hover and inactive layers never own the first paint.
  if (img.checkVisibility && !img.checkVisibility({ checkVisibilityCSS: true })) return false
  if (img.matches('[data-veil-atf], [data-active="true"], .card-img, .product-detail-img, .is-loading')) return true
  // A visible unmarked image can be transparent until its decode callback.
  return !img.matches('[aria-hidden="true"]') || (img.checkVisibility?.({ checkOpacity: true }) ?? true)
}

function imageKey(img: HTMLImageElement) {
  return JSON.stringify([img.currentSrc, img.getAttribute("src"), img.srcset, img.sizes])
}

// A route owns its listeners, timers and outstanding decode results. No parallel
// polling races or decode loops; an obsolete image never releases its replacement.
function watchScreen(change: (phase: Phase, recovery?: Recovery) => void) {
  let stopped = false
  let committed = false
  let frame = 0
  let poll = 0
  let fade = 0
  let painted = false
  let closing = false
  let expired = false
  let recovery: Recovery = null
  let root: HTMLElement | null = null
  const decodes = new WeakMap<HTMLImageElement, { key: string; done: boolean }>()

  // Coalesce a fallback timeout, DOM changes and image events in one frame.
  function tick() {
    if (!stopped && !frame) frame = window.requestAnimationFrame(inspect)
  }

  function decoded(img: HTMLImageElement) {
    if (!img.currentSrc && !img.getAttribute("src") && !img.srcset) {
      return !img.hasAttribute("data-veil-atf") && !img.matches('[data-slide][data-active="true"]')
    }
    if (img.complete && img.naturalWidth === 0 && img.naturalHeight === 0) return true
    if (!img.complete) {
      // The element can be reused during a same-URL reload.
      if (decodes.get(img)?.done) decodes.delete(img)
      return false
    }
    if (typeof img.decode !== "function") return true
    const key = imageKey(img)
    const prior = decodes.get(img)
    if (prior?.key === key) return prior.done
    const pending = { key, done: false }
    decodes.set(img, pending)
    const settle = () => {
      if (stopped || decodes.get(img) !== pending) return
      // Rejection on a complete image is terminal for this source only.
      if (key === imageKey(img) && img.complete) pending.done = true
      else decodes.delete(img)
      tick()
    }
    try {
      void img.decode().then(settle, settle)
    } catch {
      settle()
    }
    return false
  }

  function populated(main: HTMLElement) {
    if (!main.clientHeight) return false
    const title = main.querySelector("h1")
    if (!(title?.getClientRects().length && title.textContent?.trim()) && !main.innerText.trim()) return false
    const showcase = main.querySelector("[data-home-showcase-pending]")?.closest(".hp")
    if (showcase && showcase.getBoundingClientRect().bottom < window.innerHeight) return false
    for (const catalog of Array.from(main.querySelectorAll('[data-catalog-browse][data-state="success"]'))) {
      if (catalog.getClientRects().length && !catalog.querySelector(".catalog-product-grid > li")) return false
    }
    const pending = main.querySelectorAll<HTMLElement>(
      '[data-catalog-pool="atf"], .catalog-filter-shell[data-pending="true"]'
    )
    return !Array.from(pending).some(node => node.getClientRects().length > 0)
  }

  function watchShell() {
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style"],
    })
  }

  function ready() {
    const main = document.getElementById("main-content")
    if (!main) {
      if (root) {
        sizes.disconnect()
        observer.disconnect()
        root = null
      }
      watchShell()
      return false
    }
    if (main !== root) {
      observer.disconnect()
      sizes.disconnect()
      root = main
      observer.observe(main, {
        subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ["src", "srcset", "sizes", "class", "style", "hidden",
          "data-active", "data-catalog-pool", "data-pending", "data-home-showcase-pending"],
      })
      sizes.observe(main)
      painted = false
    }
    // Start decoding available media even while the catalog hydrates.
    const populatedScreen = populated(main)
    // data-veil-atf is a hint, never a whitelist. Skip inactive slideshow
    // layers and below-fold marked tiles. Include even cached visible images.
    let complete = true
    for (const img of Array.from(main.querySelectorAll("img"))) {
      if (onScreen(img) && !decoded(img)) complete = false
    }
    return populatedScreen && complete && document.fonts?.status !== "loading"
  }

  function finish() {
    if (stopped) return
    stop()
    change("idle")
  }

  function close() {
    if (closing) return
    closing = true
    change("closing", recovery)
    if (prefersReducedMotion()) return finish()
    fade = window.setTimeout(() => {
      if (hasFallback() || !ready() || !painted) {
        wait()
        tick()
        return
      }
      finish()
    }, VEIL_FADE_OUT_MS)
  }

  function wait() {
    painted = false
    if (closing) {
      window.clearTimeout(fade)
      closing = false
      // An interrupted exit must cover the replacement in this paint.
      // Only async watcher callbacks can interrupt a fade. Keep the same
      // visual mounted so the sheen continues on its original timeline.
      if (!expired) flushSync(() => change("holding"))
    }
    if (expired) {
      // The same bound releases the page, but timeout is never success.
      // Keep a non-modal recovery control until late DOM/media actually settle.
      const main = document.getElementById("main-content")
      recovery = main && !hasFallback() && populated(main) ? "media" : "page"
      change("settling", recovery)
      return
    }
    // Keep polling while the fallback exists, even if it never hydrates.
    if (!root || hasFallback()) {
      window.clearTimeout(poll)
      poll = window.setTimeout(tick, 50)
    }
  }

  function hasFallback() {
    const fallback = document.querySelector(".route-loading-fallback")
    return !!fallback && (fallback.getClientRects().length > 0 ||
      Array.from(document.querySelectorAll(".route-loading-fallback")).some(n => n.getClientRects().length > 0))
  }

  function inspect() {
    frame = 0
    window.clearTimeout(poll)
    if (stopped) return
    if (hasFallback()) {
      // A streamed fallback may unmount without ever hydrating.
      if (!root) watchShell()
      return wait()
    }
    if (!committed && !expired) {
      committed = true
      window.clearTimeout(deadline)
      deadline = window.setTimeout(expire, VEIL_IMAGE_WAIT_CAP_MS)
      change("settling")
    }
    if (!ready()) return wait()
    if (painted) return close()
    painted = true
    tick()
  }

  function expire() {
    if (stopped) return
    expired = true
    window.clearTimeout(poll)
    if (closing) return
    if (!root) watchShell()
    wait()
    tick()
  }

  // Element load does not reach window, even during capture. Listen before
  // the first frame so a quiet, unmutated image can wake the current route.
  function onImage(event: Event) {
    if (event.target instanceof HTMLImageElement) tick()
  }

  function stop() {
    stopped = true
    observer.disconnect()
    sizes.disconnect()
    window.cancelAnimationFrame(frame)
    window.clearTimeout(poll)
    window.clearTimeout(fade)
    window.clearTimeout(deadline)
    for (const event of events) window.removeEventListener(event, tick, true)
    document.removeEventListener("load", onImage, true)
    document.removeEventListener("error", onImage, true)
    document.fonts?.removeEventListener("loadingdone", tick)
    document.fonts?.removeEventListener("loadingerror", tick)
  }

  const observer = new MutationObserver(records => {
    // A source can change after this frame's rAF. Check the committed DOM
    // before paint only during exit. Unrelated mutations leave it running.
    if (closing && !stopped && !expired && (hasFallback() || !ready())) wait()
    if (!closing && records.some(r => r.type !== "attributes" ||
        r.target instanceof HTMLImageElement || r.attributeName === "hidden")) painted = false
    tick()
  })
  const sizes = new ResizeObserver(tick)
  const events = ["resize", "scroll", "transitionend", "animationend", "pageshow"]
  for (const event of events) window.addEventListener(event, tick, true)
  document.addEventListener("load", onImage, true)
  document.addEventListener("error", onImage, true)
  document.fonts?.addEventListener("loadingdone", tick)
  document.fonts?.addEventListener("loadingerror", tick)
  let deadline = window.setTimeout(expire, VEIL_IMAGE_WAIT_CAP_MS + 2000)
  tick()
  return stop
}

function readChromeSection(): SiteSection {
  const s = document.querySelector(".site-header")?.getAttribute("data-section")
  return s === "kids" || s === "bespoke" ? s : "main"
}

type VeilSnapshot = {
  phase: Phase
  from: SiteSection
  bootCover: boolean
  recovery: Recovery
}

// One browser watcher per provider. Publish an atomic snapshot before paint,
// including when a cached destination has no loading fallback.
function createScreenStore() {
  const initial: VeilSnapshot = { phase: "loading", from: "main", bootCover: true, recovery: null }
  let current = initial
  let cancel: (() => void) | null = null
  let started = false
  let clickedFrom: SiteSection | null = null
  const listeners = new Set<() => void>()

  function publish(next: VeilSnapshot) {
    if (current.phase === next.phase && current.from === next.from &&
        current.recovery === next.recovery && current.bootCover === next.bootCover) return
    current = next
    listeners.forEach(notify => notify())
  }

  function stop() {
    cancel?.()
    cancel = null
  }

  function start() {
    const from = clickedFrom ?? (started && current.phase !== "idle" ? current.from : readChromeSection())
    started = true
    clickedFrom = null
    stop()
    cancel = watchScreen((phase, recovery = null) => {
      if (phase === "idle") cancel = null
      publish({ phase, recovery, from, bootCover: current.bootCover && !recovery && phase !== "idle" })
    })
    document.querySelector(".route-veil-boot")?.setAttribute("data-veil-managed", "1")
    publish({ ...current, phase: "loading", from, recovery: null })
  }

  return {
    start,
    stop,
    capture() { clickedFrom = readChromeSection() },
    dismiss() {
      stop()
      publish({ ...current, phase: "idle", recovery: null, bootCover: false })
    },
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
    snapshot: () => current,
    serverSnapshot: () => initial,
  }
}

export function RouteVeilProvider({ children }: { children: ReactNode }) {
  const [screen] = useState(createScreenStore)
  const { phase, from, bootCover, recovery } = useSyncExternalStore(
    screen.subscribe, screen.snapshot, screen.serverSnapshot
  )
  const pathname = usePathname()

  // Capture the section being left before navigation flips the header.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return
      const el = e.target
      if (!(el instanceof Element) || !el.closest("a[href]")) return
      screen.capture()
    }
    const onPop = () => {
      screen.capture()
    }
    document.addEventListener("click", onClick, true)
    window.addEventListener("popstate", onPop)
    return () => {
      document.removeEventListener("click", onClick, true)
      window.removeEventListener("popstate", onPop)
    }
  }, [screen])

  useLayoutEffect(() => {
    screen.start()
    return screen.stop
  }, [pathname, screen])

  return (
    <RouteVeilContext.Provider value={screen.start}>
      {children}
      {recovery ? (
        <aside className="route-recovery" data-kind={recovery} data-closing={phase === "closing"}>
          <span role="status">
            {recovery === "page" ? "Страница ещё загружается" : "Загружаем фотографии и оформление"}
          </span>
          <button type="button" onClick={() => window.location.reload()}>Обновить страницу</button>
          {recovery === "media" && (
            <button type="button" onClick={screen.dismiss}>Скрыть</button>
          )}
        </aside>
      ) : (
        <RouteVeil phase={phase} from={from} bootCover={bootCover} />
      )}
    </RouteVeilContext.Provider>
  )
}

export function useRouteVeilLoading(): void {
  const start = useContext(RouteVeilContext)
  useLayoutEffect(start, [start])
}

function RouteVeil({
  phase,
  from,
  bootCover,
}: {
  phase: Phase
  from: SiteSection
  bootCover: boolean
}) {
  const { target } = useSiteSectionTransition()
  const [section, setSection] = useState<SiteSection>(from)
  const [top, setTop] = useState(0)
  const visible = phase !== "idle"

  /* Mount in the colour of the section being left, flip to the destination
     after the fade-in. Same-section navigations mount settled. */
  const [seenPhase, setSeenPhase] = useState<Phase>("idle")
  if (phase !== seenPhase) {
    setSeenPhase(phase)
    if (phase === "loading" && seenPhase !== "loading") setSection(from)
  }
  useEffect(() => {
    if (!visible || section === target) return
    const timer = window.setTimeout(() => setSection(target), SECTION_FLIP_MS)
    return () => window.clearTimeout(timer)
  }, [visible, section, target])

  /* Cover starts under the sticky header (54+46 desktop, logo+burger rows
     on phones), whatever its current height. Layout effect: no first frame
     with the veil over the header. First document load keeps top=0 in SSR
     so the loader covers the assembling page including chrome. */
  useLayoutEffect(() => {
    if (!visible) return
    if (bootCover) return
    const header = document.querySelector<HTMLElement>(".site-header")
    if (!header) return
    const apply = () => setTop(Math.round(header.getBoundingClientRect().bottom))
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(header)
    return () => ro.disconnect()
  }, [visible, bootCover])

  if (!visible) return null

  return (
    <div
      className={`route-veil route-veil-${phase}${bootCover ? " route-veil-boot" : ""}`}
      data-section={section}
      style={{ top }}
      aria-hidden="true"
    >
      <div className="route-veil-body">
        <LoadingVisualStack />
        <p className="system-state-loading-text">{systemCopy.loading.label}</p>
      </div>
    </div>
  )
}
