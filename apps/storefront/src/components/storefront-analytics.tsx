"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { CopyLines } from "@/components/copy-lines"
import { writeYmConsentToDocument } from "@/lib/analytics-consent"
import type { YmConsent } from "@/lib/analytics-config"
import { isMetrikaDisabled, teardownYandexMetrika } from "@/lib/analytics-metrika"
import { bindMetrikaGoals } from "@/lib/analytics-goals"
import { analyticsConsentCopy } from "@/lib/woodright-copy"

type Props = {
  counterId: string
  initialConsent: YmConsent | null
}

type YmStub = ((id: number, method: string, ...args: unknown[]) => void) & {
  a?: unknown[][]
  l?: number
}

declare global {
  interface Window {
    ym?: YmStub
  }
}

let metrikaBootstrappedFor: string | null = null

function ensureMetrika(counterId: string): void {
  const id = Number(counterId)
  if (!Number.isInteger(id) || id <= 0) return
  if (typeof window === "undefined") return
  if (metrikaBootstrappedFor === counterId) return

  try {
    if (typeof window.ym !== "function" || isMetrikaDisabled(window.ym)) {
      const stub: YmStub = (...args: unknown[]) => {
        stub.a = stub.a || []
        stub.a.push(args)
      }
      stub.l = Date.now()
      window.ym = stub
      const script = document.createElement("script")
      script.async = true
      script.src = "https://mc.yandex.ru/metrika/tag.js"
      script.onerror = () => {
        /* Ad blocker / CSP / network: storefront stays usable. */
      }
      document.head.appendChild(script)
      window.ym(id, "init", {
        clickmap: false,
        trackLinks: true,
        accurateTrackBounce: true,
        webvisor: false,
        ecommerce: false,
      })
    }
    metrikaBootstrappedFor = counterId
  } catch {
    /* Never let analytics break checkout or navigation. */
  }
}

export function resetMetrikaBootstrapForTests(): void {
  metrikaBootstrappedFor = null
}

export function StorefrontAnalytics({
  counterId,
  initialConsent,
}: Props) {
  const pathname = usePathname()
  const [consent, setConsent] = useState<YmConsent | null>(initialConsent)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsButton = useRef<HTMLElement | null>(null)
  const firstChoiceButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  const loaded = useRef(false)
  const lastHit = useRef<string | null>(null)

  useEffect(() => {
    function openSettings(event: Event) {
      event.preventDefault()
      settingsButton.current = event.target instanceof HTMLElement ? event.target : null
      if (settingsOpen) firstChoiceButton.current?.focus()
      else setSettingsOpen(true)
    }
    document.addEventListener("woodright:open-cookie-settings", openSettings)
    return () => document.removeEventListener("woodright:open-cookie-settings", openSettings)
  }, [settingsOpen])

  const enable = useCallback(() => {
    if (loaded.current) return
    loaded.current = true
    ensureMetrika(counterId)
    lastHit.current = pathname
  }, [counterId, pathname])

  useEffect(() => {
    if (consent !== "1") return
    enable()
  }, [consent, enable])

  useEffect(() => {
    if (consent !== "1") return
    return bindMetrikaGoals(window, counterId)
  }, [consent, counterId])

  useEffect(() => {
    if (consent !== "1") return
    if (!loaded.current) return
    if (lastHit.current === pathname) return
    lastHit.current = pathname
    const id = Number(counterId)
    if (!Number.isInteger(id) || id <= 0) return
    window.ym?.(id, "hit", window.location.href)
  }, [consent, counterId, pathname])

  useEffect(() => {
    if (returnFocus.current && consent !== null && !settingsOpen) {
      returnFocus.current = false
      settingsButton.current?.focus()
    }
  }, [consent, settingsOpen])

  useEffect(() => {
    if (settingsOpen) firstChoiceButton.current?.focus()
  }, [settingsOpen])

  function choose(next: YmConsent) {
    returnFocus.current = true
    setSettingsOpen(false)
    writeYmConsentToDocument(next)
    if (next === "0") {
      teardownYandexMetrika(counterId, window, document)
      resetMetrikaBootstrapForTests()
      loaded.current = false
      lastHit.current = null
    }
    setConsent(next)
  }

  if (consent !== null && !settingsOpen) {
    return null
  }

  return (
    <div
      id="analytics-consent-panel"
      className="analytics-consent"
      role="region"
      aria-label={analyticsConsentCopy.regionLabel}
    >
      <div className="analytics-consent-inner">
        <CopyLines
          className="analytics-consent-lead"
          lines={analyticsConsentCopy.lead}
        />
        <p className="analytics-consent-more">
          <Link href="/cookies">{analyticsConsentCopy.cookiesLink}</Link>
        </p>
        {consent !== null ? (
          <button type="button" className="analytics-consent-revoke-btn" onClick={() => {
            returnFocus.current = true
            setSettingsOpen(false)
          }}>Закрыть настройки</button>
        ) : null}
        <div className="analytics-consent-actions">
          <button
            ref={firstChoiceButton}
            type="button"
            className="btn btn-secondary"
            onClick={() => choose("1")}
          >
            {analyticsConsentCopy.accept}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => choose("0")}
          >
            {analyticsConsentCopy.decline}
          </button>
        </div>
      </div>
    </div>
  )
}
