"use client"

import { useEffect, useRef, type ReactNode } from "react"

export function ProcessTrack({ children }: { children: ReactNode }) {
  const track = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = track.current
    if (!list) return
    const steps = Array.from(list.querySelectorAll<HTMLElement>(":scope > li"))
    if (steps.length < 2) return

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0
    let active = -1

    const reset = () => {
      delete list.dataset.motion
      list.style.removeProperty("--step-x")
      list.style.removeProperty("--step-y")
      for (const step of steps) delete step.dataset.active
      active = -1
    }

    // The dots sit at the start of each item. Use real offsets, including
    // wrapped lines, and do not change the geometry we measure.
    const update = () => {
      frame = 0
      if (reduce.matches) return reset()
      const top = list.getBoundingClientRect().top
      const height = window.innerHeight
      if (!height) return
      const vertical = steps[1].offsetTop !== steps[0].offsetTop
      const positions = steps.map(step => vertical ? step.offsetTop : step.offsetLeft)
      const first = positions[0]
      const last = positions[positions.length - 1]
      const target = vertical
        ? height / 2 - top - 7.5
        : first + (last - first) * (height * 0.74 - top) / (height * 0.48)
      const pos = Math.min(last, Math.max(first, target))
      const next = positions.reduce((best, point, i) =>
        Math.abs(point - pos) < Math.abs(positions[best] - pos) ? i : best, 0)
      list.style.setProperty("--step-x", (vertical ? 0 : pos) + "px")
      list.style.setProperty("--step-y", (vertical ? pos : 0) + "px")
      list.dataset.motion = "on"
      if (active !== next) {
        if (active >= 0) delete steps[active].dataset.active
        steps[next].dataset.active = "true"
        active = next
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(list)
    observer.observe(document.body)
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    reduce.addEventListener("change", schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      reduce.removeEventListener("change", schedule)
      reset()
    }
  }, [])

  return <ol className="bsp-steps" ref={track}>{children}</ol>
}
