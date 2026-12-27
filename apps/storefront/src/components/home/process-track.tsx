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
    const legMs = 260
    let active = -1
    let target = -1
    let progress = 0
    let lastFrame: number | null = null

    const reset = () => {
      delete list.dataset.motion
      list.style.removeProperty("--step-x")
      list.style.removeProperty("--step-y")
      for (const step of steps) delete step.dataset.active
      active = target = -1
      lastFrame = null
    }

    const update = (time: number) => {
      frame = 0
      if (reduce.matches) return reset()
      const height = window.innerHeight
      const box = list.getBoundingClientRect()
      if (!height || !box.width) return

      // Both circles are 15px. Use fractional origins in the same coordinate
      // system, including after a font change or a switch to the mobile grid.
      const rects = steps.map(step => step.getBoundingClientRect())
      const vertical = rects[1].top !== rects[0].top
      const stops = rects.map(rect => vertical ? rect.top - box.top : rect.left - box.left)
      const last = stops.length - 1
      const cursor = vertical
        ? height / 2 - box.top - 7.5
        : stops[0] + (stops[last] - stops[0]) * (height * 0.74 - box.top) / (height * 0.48)

      // Scroll selects a stop, never a pixel. Cross the midpoint by another
      // 6% of the local interval before switching direction at that boundary.
      if (target < 0) {
        target = stops.reduce((best, point, i) =>
          Math.abs(point - cursor) < Math.abs(stops[best] - cursor) ? i : best, 0)
        progress = target
      } else {
        const threshold = (to: number) => stops[target] + 0.56 * (stops[to] - stops[target])
        while (target < last && cursor > threshold(target + 1)) target++
        while (target > 0 && cursor < threshold(target - 1)) target--
      }

      // Only the latest destination matters. Reverse on the same curve and
      // land exactly on each intermediate stop, even after a stalled frame.
      if (progress !== target) {
        const dt = lastFrame === null ? 0 : Math.min(50, time - lastFrame)
        progress = target > progress
          ? Math.min(Math.floor(progress) + 1, progress + dt / legMs)
          : Math.max(Math.ceil(progress) - 1, progress - dt / legMs)
      }
      lastFrame = progress === target ? null : time
      const from = Math.floor(progress)
      const t = progress - from
      const ease = t * t * (3 - 2 * t)
      const pos = stops[from] + (stops[Math.min(from + 1, last)] - stops[from]) * ease
      const next = Math.round(progress)
      list.style.setProperty("--step-x", (vertical ? 0 : pos) + "px")
      list.style.setProperty("--step-y", (vertical ? pos : 0) + "px")
      list.dataset.motion = "on"
      if (active !== next) {
        if (active >= 0) delete steps[active].dataset.active
        steps[next].dataset.active = "true"
        active = next
      }
      if (progress !== target) frame = requestAnimationFrame(update)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(list)
    for (const step of steps) observer.observe(step)
    observer.observe(document.body)
    document.fonts.addEventListener("loadingdone", schedule)
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    reduce.addEventListener("change", schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.fonts.removeEventListener("loadingdone", schedule)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      reduce.removeEventListener("change", schedule)
      reset()
    }
  }, [])

  return <ol className="bsp-steps" ref={track}>{children}</ol>
}
