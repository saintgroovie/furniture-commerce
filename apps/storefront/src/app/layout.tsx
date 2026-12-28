import type { Metadata, Viewport } from "next"
import Link from "next/link"
import { LegacyRu4Boundary } from "@/components/legacy-ru4-recovery"
import { cookies, headers } from "next/headers"
import { notFound } from "next/navigation"
import { getProduct, NOT_FOUND } from "@/lib/api/products"
import { getCachedRoomSetStorefrontBySlug, NOT_FOUND as ROOM_NOT_FOUND } from "@/lib/api/room-sets"
import { StorefrontAnalytics } from "@/components/storefront-analytics"
import { CatalogDocumentBoundary } from "@/components/catalog-document-boundary"
import { CatalogFreshness } from "@/components/catalog-freshness"
import { getSiteUrl } from "@/lib/api/base"
import {
  loadAnalyticsPublicConfig,
  parseYmConsent,
  webmasterVerificationMetadata,
  YM_CONSENT_COOKIE,
} from "@/lib/analytics-config"
import {
  HeaderHoverDropdown,
  HeaderHoverDropdownProvider,
} from "@/components/contacts-nav-dropdown"
import { HeaderCartLink } from "@/components/header-cart-link"
import { HeaderLogo } from "@/components/header-logo"
import { MobileNav } from "@/components/mobile-nav"
import { NavDropdown } from "@/components/nav-dropdown"
import { ShowroomContactsContent } from "@/components/showroom-contacts-content"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { RouteVeilProvider } from "@/lib/route-veil"
import { SiteSectionProvider } from "@/lib/use-site-section"
import { buildOrganizationJsonLd } from "@/lib/organization-json-ld"
import { jsonLdHtml } from "@/lib/json-ld"
import { CspNonceProvider } from "@/lib/csp-nonce"
import { indexingRobotsMetadata } from "@/lib/indexing-policy"
import {
  a11yCopy,
  bespokeSectionNav,
  nav as navCopy,
  seo,
} from "@/lib/woodright-copy"
import "./globals.css"
import "@/components/site-footer.css"

// Local Design Mode: do not use next/font/google. Google Fonts TLS stalls freeze
// Cursor Browser / Design Mode. System stack keeps UI responsive offline.
const localSansClass = "wr-local-sans"

export async function generateMetadata(): Promise<Metadata> {
  const verification = webmasterVerificationMetadata()
  return {
    metadataBase: new URL(getSiteUrl()),
    applicationName: "Woodright",
    title: { default: "Woodright", template: "%s | Woodright" },
    description: seo.home.description,
    // Demo/staging fail-closed: noindex/nofollow/noarchive (WOODRIGHT_INDEXING_MODE).
    robots: indexingRobotsMetadata(),
    openGraph: {
      siteName: "Woodright",
      locale: "ru_RU",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
    ...(verification ? { verification } : {}),
  }
}

export const viewport: Viewport = {
  themeColor: "#faf8f5",
  width: "device-width",
  initialScale: 1,
  /* Enables non-zero env(safe-area-inset-*) on iOS Safari. */
  viewportFit: "cover",
}

const organizationJsonLd = buildOrganizationJsonLd(getSiteUrl())

/**
 * Root `loading.tsx` flushes a 200 shell before a nested page can call
 * `notFound()`. Draft and unknown products are rejected here, outside that
 * boundary, so the buyer response is a real HTTP 404.
 */
async function rejectUnpublishedProduct(headerList: Headers) {
  const path = headerList.get("x-woodright-pathname") ?? ""
  const match = path.match(/^\/product\/([^/]+)\/?$/)
  if (!match?.[1]) return
  let id = match[1]
  try {
    id = decodeURIComponent(id)
  } catch {
    notFound()
  }
  try {
    await getProduct(id)
  } catch (e) {
    if (e instanceof Error && e.message === NOT_FOUND) notFound()
    throw e
  }
}

/** Resolve missing rooms before the root loading boundary can send a 200 shell. */
async function rejectMissingRoom(headerList: Headers) {
  const path = headerList.get("x-woodright-pathname") ?? ""
  const match = path.match(/^\/rooms\/([^/]+)\/?$/)
  if (!match?.[1]) return
  let slug = match[1]
  try {
    slug = decodeURIComponent(slug)
  } catch {
    notFound()
  }
  let data: { room_set?: Record<string, unknown> }
  try {
    data = await getCachedRoomSetStorefrontBySlug(slug)
  } catch (e) {
    if (e instanceof Error && e.message === ROOM_NOT_FOUND) notFound()
    // The page reuses this cached rejection and retains its existing error UI.
    return
  }
  if (!data.room_set) notFound()
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // CSP nonce from middleware (x-nonce). Required for JSON-LD + Next bootstrap.
  const headerList = await headers()
  await rejectUnpublishedProduct(headerList)
  await rejectMissingRoom(headerList)
  const entryPath = headerList.get("x-woodright-pathname")
  const outlet =
    entryPath === "/catalog" || entryPath === "/kids/catalog" ? (
      <CatalogDocumentBoundary entryPath={entryPath}>{children}</CatalogDocumentBoundary>
    ) : children
  const nonce = headerList.get("x-nonce") ?? undefined
  const analytics = loadAnalyticsPublicConfig()
  const ymConsent = analytics.yandexMetrikaId
    ? parseYmConsent((await cookies()).get(YM_CONSENT_COOKIE)?.value)
    : null
  return (
    <html lang="ru" className={localSansClass}>
      <body>
        <CspNonceProvider nonce={nonce}>
        <CatalogFreshness />
        <noscript>
          <style>{`.route-veil{display:none!important}.route-fallback-recovery{display:block!important}`}</style>
        </noscript>
        {/* Recovery only if hydration never installed the route watcher. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              "setTimeout(function(){var n=document.querySelector('.route-veil-boot:not([data-veil-managed])');if(n)n.setAttribute('data-veil-failsafe','1');},15000);",
          }}
        />
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(organizationJsonLd) }}
        />
        <a href="#main-content" className="skip-link">
          {a11yCopy.skipToContent}
        </a>
        {/* Provider sits above both the header and <main> so the sticky
            header tint and the route loader share one kids flag (pathname
            + optimistic link clicks). */}
        <SiteSectionProvider>
        {/* Veil = the visible route loader; it renders after <footer> as a
            fixed cover under the header (see lib/route-veil.tsx). */}
        <RouteVeilProvider>
        <SiteHeader>
          {/* Top bar */}
          <HeaderHoverDropdownProvider>
          <div className="header-top">
            <div className="container header-top-inner">
              <div className="header-top-left">
                <HeaderHoverDropdown
                  id="showroom"
                  href="/contacts"
                  label={navCopy.showroom}
                  panelVariant="showroom"
                  align="start"
                >
                  <ShowroomContactsContent
                    variant="showroom"
                    idPrefix="header-showroom"
                  />
                </HeaderHoverDropdown>
              </div>
              <HeaderLogo />
              <div className="header-top-right">
                <Link href="/designers">{navCopy.designers}</Link>
                <HeaderHoverDropdown
                  id="contacts"
                  href="/contacts"
                  label={navCopy.contacts}
                  panelVariant="contacts"
                  align="end"
                >
                  <ShowroomContactsContent
                    variant="contacts"
                    idPrefix="header-contacts"
                  />
                </HeaderHoverDropdown>
              </div>
            </div>
          </div>
          </HeaderHoverDropdownProvider>

          {/* Main nav */}
          <div className="header-main">
            <div className="container header-main-inner">
              <nav className="header-nav" aria-label="Основная навигация">
                {/* Canonical IA: Каталог → Комнаты → Детская → По проекту → О бренде */}
                <NavDropdown
                  href="/catalog"
                  label={navCopy.catalog}
                  items={[
                    { label: "Все", href: "/catalog" },
                    { label: "Готовые", href: "/catalog?product_type=STANDARD" },
                    { label: "С выбором исполнения", href: "/catalog?product_type=CONFIGURABLE" },
                  ]}
                />

                <Link href="/rooms" className="header-nav-link">{navCopy.rooms}</Link>

                <NavDropdown
                  href="/kids"
                  label={navCopy.kids}
                  className="header-nav-kids"
                  items={[
                    { label: "Каталог", href: "/kids/catalog" },
                    { label: "Росписи Вилли Винки", href: "/kids/willie-winkie" },
                    { label: "Комнаты", href: "/kids/rooms" },
                    { label: "О разделе", href: "/kids" },
                  ]}
                />

                <NavDropdown
                  href="/bespoke"
                  label={navCopy.bespoke}
                  className="header-nav-bespoke"
                  items={[
                    ...bespokeSectionNav.tabs,
                    bespokeSectionNav.cta,
                    { label: "Дизайнерам", href: "/designers" },
                  ]}
                />

                <NavDropdown
                  href="/about"
                  label={navCopy.about}
                  items={[
                    { label: "О компании", href: "/about" },
                    { label: navCopy.partners, href: "/partners" },
                    { label: "Производство", href: "/about/production" },
                    { label: "Материалы", href: "/about/materials" },
                  ]}
                />
              </nav>
              <HeaderCartLink />
            </div>
          </div>

          <MobileNav />
        </SiteHeader>
        <main id="main-content" className="container page-section" tabIndex={-1}>
          <LegacyRu4Boundary>{outlet}</LegacyRu4Boundary>
        </main>
        <SiteFooter year={new Date().getFullYear()}>
          {analytics.yandexMetrikaId ? (
            <StorefrontAnalytics
              counterId={analytics.yandexMetrikaId}
              initialConsent={ymConsent}
            />
          ) : null}
        </SiteFooter>
        </RouteVeilProvider>
        </SiteSectionProvider>

        </CspNonceProvider>
      </body>
    </html>
  )
}
