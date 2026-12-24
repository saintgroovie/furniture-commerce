"use client"

import { useEffect, useRef, type ReactNode } from "react"

type Props = { id: string; href: string; className: string; children: ReactNode }

/** Keep native fragment scrolling. Restore keyboard focus only on an untouched return. */
export function ProjectLink({ id, href, className, children }: Props) {
  const ref = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const link = ref.current
    const hash = "#" + id
    if (!link || location.hash !== hash || document.activeElement !== document.body) return

    const controller = new AbortController()
    let frame = 0
    const stop = () => {
      clearTimeout(timer)
      controller.abort()
      cancelAnimationFrame(frame)
    }
    const timer = window.setTimeout(stop, 1000)
    for (const type of ["pointerdown", "keydown", "focusin", "wheel", "touchstart", "hashchange", "pagehide", "visibilitychange"]) {
      window.addEventListener(type, stop, { capture: true, passive: true, signal: controller.signal })
    }

    // The fragment can scroll into view after hydration. Allow a paint first.
    const deadline = performance.now() + 1000
    const restore = () => {
      if (controller.signal.aborted || !link.isConnected || location.hash !== hash ||
          document.activeElement !== document.body || performance.now() > deadline) return stop()
      const rect = link.getBoundingClientRect()
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) {
        frame = requestAnimationFrame(restore)
        return
      }
      stop()
      link.focus({ preventScroll: true })
    }
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(restore) })
    return stop
  }, [id])

  return <a ref={ref} id={id} href={href} className={className}>{children}</a>
}
