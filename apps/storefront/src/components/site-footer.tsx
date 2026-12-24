"use client"

import Image from "next/image"
import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BespokeBadge } from "@/components/bespoke-badge"
import { WoodrightWordmark } from "@/components/woodright-wordmark"
import { bespokeMedia } from "@/components/home/bespoke-media"
import { footer } from "@/lib/woodright-copy"
import { useChromeVisual, useSiteSection } from "@/lib/use-site-section"

const sectionImages = {
  main: "/images/footer/bedroom-cloud-daylight.webp",
  kids: "/editorial/home/craft/ants-village-nursery-modern.webp",
  bespoke: bespokeMedia.directions.furniture.src,
} as const

/** Shared buyer footer. Section identity follows the header's transition. */
export function SiteFooter({ year, children }: { year: number; children?: ReactNode }) {
  const pathname = usePathname()
  const isProjects = pathname === "/partners" || pathname.startsWith("/partners/")
  const section = useSiteSection()
  const { section: visual, kids: visualKids, snap } = useChromeVisual()
  const homeHref = section === "kids" ? "/kids" : section === "bespoke" ? "/bespoke" : "/"
  const invitation = isProjects ? footer.projectInvitation : footer.invitation

  return (
    <footer className={`wr-footer${snap ? " is-kids-snap" : ""}`} data-section={visual} id="site-footer">
      <section className={`wr-footer-invitation${isProjects ? " wr-footer-invitation--projects" : ""}`} aria-labelledby="footer-invitation-title">
        <div className="wr-footer-photo" data-section={section}>
          <Image src={isProjects ? "/images/footer/projects-workshop-soft.webp" : sectionImages[section]} alt={isProjects ? "Столярная работа и белые чертежи на коричневой бумаге" : ""} fill sizes="(max-width: 759px) 100vw, 55vw" loading="lazy" unoptimized={section === "kids"} />
        </div>
        <div className="wr-footer-invitation-copy">
          <p className="wr-footer-eyebrow">{invitation.eyebrow}</p>
          <h2 id="footer-invitation-title">
            {invitation.title.map((line) => <span key={line}>{line}</span>)}
          </h2>
          <p className="wr-footer-invitation-text">{invitation.body}</p>
          <div className="wr-footer-actions">
            <Link href="/bespoke/request" className="wr-footer-primary">{invitation.primary}</Link>
            {isProjects ? <Link href="/designers" className="wr-footer-secondary">{footer.projectInvitation.designers}</Link> : null}
            <Link href="/about/production" className="wr-footer-secondary">{invitation.secondary}<Image src="/images/footer/arrow-right.svg" alt="" width={24} height={24} /></Link>
          </div>
        </div>
      </section>

      <div className="wr-footer-navigation">
        <div className="wr-footer-grid">
          <div className="wr-footer-brand">
            <Link href={homeHref} className="wr-footer-brand-link" aria-label="Woodright - на главную">
              <WoodrightWordmark className="wr-footer-small-wordmark" />
              <span className={`logo-kids-slot${visualKids ? " is-visible" : ""}${snap ? " is-snap" : ""}`} aria-hidden="true">
                <span className="logo-kids-badge">Kids</span>
              </span>
              {visual === "bespoke" ? <BespokeBadge /> : null}
            </Link>
            <p>{footer.brandText.map((line) => <span key={line}>{line}</span>)}</p>
          </div>
          <nav className="wr-footer-nav" aria-label="Разделы сайта">
            {footer.columns.map((column) => (
              <div className="wr-footer-column" key={column.title}>
                <h3>{column.title}</h3>
                <ul>
                  {column.links.map((link, index) => {
                    if ("joinPrevious" in link && link.joinPrevious) return null
                    const next = column.links[index + 1]
                    const continuation = next && "joinPrevious" in next && next.joinPrevious ? next : null
                    return (
                      <li key={link.href}>
                        <Link href={link.href}>{link.label}</Link>
                        {continuation ? <> <Link href={continuation.href}>{continuation.label}</Link></> : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      </div>

      <div className="wr-footer-signature">
        <div className="wr-footer-signature-inner">
          <Link href={homeHref} className="wr-footer-display-wordmark" aria-label="Woodright - на главную">WOODRIGHT</Link>
          <div className="wr-footer-bottom">
            <span>{footer.copyright(year)}</span>
            <nav aria-label="Правовая информация">
              <ul>{footer.legalLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} onClick={link.href === "/cookies" ? (event) => {
                    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                    // Keep the policy-page fallback when the consent controller is absent.
                    const request = new Event("woodright:open-cookie-settings", { bubbles: true, cancelable: true })
                    if (!event.currentTarget.dispatchEvent(request)) event.preventDefault()
                  } : undefined}>{link.label}</Link>
                </li>
              ))}</ul>
            </nav>
          </div>
          {children}
        </div>
      </div>
    </footer>
  )
}
