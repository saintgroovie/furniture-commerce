import { RelatedModelLinks } from "@/components/related-model-links"
import { CategoryLinks } from "@/components/category-links"
import Link from "next/link"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { ProductCard } from "@/components/product-card"
import { catalogBrowseSnapshot } from "@/lib/catalog-browse-snapshot"
import { CatalogBrowseClient } from "@/components/catalog-browse-client"
import { CatalogFilterControls } from "@/components/catalog-filter-controls"
import { getSiteUrl } from "@/lib/api/base"
import { indexingCanonical } from "@/lib/indexing-policy"
import { getCatalogProducts } from "@/lib/api/products"
import {
  getPromotionSlot,
  type PromotionSlotPayload,
} from "@/lib/api/promotion-slot"
import {
  toCatalogBrowseClientProducts,
  toClientPromotionSlot,
} from "@/lib/catalog-browse-client-product"
import {
  catalogBrowseDisplayEntries,
  scopeCatalogBrowsePool,
} from "@/lib/catalog-browse-pool"
import { CatalogItemListJsonLd } from "@/components/catalog-item-list-json-ld"
import {
  fetchKidsRoomSetMembership,
  resolveKidsProducts,
} from "@/lib/kids"
import { BESPOKE_PRODUCT_TYPE } from "@/lib/bespoke"
import { groupProductsForDisplay } from "@/lib/display-group"
import {
  isMedusaCanonicalSeedDemoProduct,
  isProductInMainCatalogScope,
} from "@/lib/catalog-scope"
import {
  catalogLegacyTypeRedirectQuery,
  buildCatalogHref,
  parseCatalogFilterState,
} from "@/lib/catalog-filter-params"
import {
  applyCatalogFilters,
  buildAllCatalogFacets,
  sortDisplayEntries,
} from "@/lib/catalog-filters"
import { actions, catalogCopy, seo } from "@/lib/woodright-copy"
import { pageTitle } from "@/lib/page-title"
import { CopyLines } from "@/components/copy-lines"
import { formatRuInline } from "@/lib/format-ru-copy"
import { catalogCardAtfFlags } from "@/lib/catalog-atf"

// Base catalog path only - filter/sort/pagination query strings are not
// separate canonical targets (SEO contract: one indexable catalog URL).
const catalogCanonical = indexingCanonical(`${getSiteUrl()}/catalog`)

export const metadata: Metadata = {
  title: pageTitle(seo.catalog.title),
  description: seo.catalog.description,
  openGraph: {
    title: seo.catalog.title,
    description: seo.catalog.description,
    url: "/catalog",
  },
  ...(catalogCanonical ? { alternates: catalogCanonical } : {}),
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolvedSearchParams = await searchParams
  const legacyQs = catalogLegacyTypeRedirectQuery(resolvedSearchParams)
  if (legacyQs) redirect(`/catalog?${legacyQs}`)

  const filterState = parseCatalogFilterState(resolvedSearchParams)
  const bespokeOnly = filterState.type === BESPOKE_PRODUCT_TYPE

  let scoped: Record<string, unknown>[]
  let promotionSlot: PromotionSlotPayload | null = null
  try {
    const membership = fetchKidsRoomSetMembership()
    const [storeData, , slot] = await Promise.all([
      getCatalogProducts({
        // Select the full section, never just visible cards or representatives.
        // All prices needed by facets, filters and groups still get their proof.
        async selectProducts(storeProducts) {
          const { ids } = await resolveKidsProducts({ storeProducts, membership: await membership })
          if (!bespokeOnly) return scopeCatalogBrowsePool(storeProducts, "main", Array.from(ids))
          return storeProducts.filter(p => {
            if (ids.has(p.id as string)) return false
            if (!isProductInMainCatalogScope(p) || isMedusaCanonicalSeedDemoProduct(p)) return false
            return (p.product_classification as { product_type?: string } | undefined)
              ?.product_type === BESPOKE_PRODUCT_TYPE
          })
        },
      }),
      membership,
      bespokeOnly ? Promise.resolve(null) : getPromotionSlot(),
    ])
    promotionSlot = slot
    if (!Array.isArray(storeData.products)) throw new Error("Malformed catalog")
    scoped = storeData.products
  } catch {
    return (
      <div data-state="error">
        <div className="catalog-hero">
          <h1>{catalogCopy.h1}</h1>
          <CopyLines
            className="info-text"
            style={{ marginTop: "0.5rem" }}
            lines={catalogCopy.loadError}
          />
        </div>
        <div className="nav-links" style={{ marginTop: "1rem" }}>
          <a href={buildCatalogHref("/catalog", filterState)}>Повторить загрузку</a>
          <Link href="/">{actions.toHome}</Link>
        </div>
      </div>
    )
  }

  if (bespokeOnly) {
    const filtered = applyCatalogFilters(scoped, filterState)
    const facets = buildAllCatalogFacets(scoped, filterState)
    const displayEntries = sortDisplayEntries(
      groupProductsForDisplay(filtered),
      filterState.sort
    )
    return (
      <div data-state={displayEntries.length === 0 ? "empty" : "success"}>
        <div className="catalog-hero">
          <h1>{catalogCopy.h1}</h1>
          <p className="info-text catalog-hero-lead">
            <span>{formatRuInline(catalogCopy.lead)}</span>{" "}
            <Link href="/kids/catalog" className="catalog-hero-kids-link">
              {formatRuInline(catalogCopy.kidsLead)}{"\u00a0"}
              <span aria-hidden="true">→</span>
            </Link>
          </p>
        </div>
        <CatalogFilterControls
          basePath="/catalog"
          state={filterState}
          facets={facets}
          resultCount={displayEntries.length}
          showBespokeCta
        >
          {displayEntries.length === 0 ? (
            <div className="status-message catalog-empty-state">
              <p style={{ fontWeight: 500 }}>{catalogCopy.emptyFilteredTitle}</p>
              <CopyLines lines={catalogCopy.emptyFilteredBody} />
              <div
                className="nav-links nav-links-center"
                style={{ marginTop: "1rem" }}
              >
                <Link href="/catalog">{actions.resetFilters}</Link>
                <Link href="/bespoke/request">{actions.discussProject}</Link>
              </div>
            </div>
          ) : (
            <ul className="product-grid catalog-product-grid">
              {displayEntries.map((entry, index) => {
                const atf = catalogCardAtfFlags(index)
                return (
                <li key={(entry.product as Record<string, unknown>).id as string}>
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
          )}
        </CatalogFilterControls>
      </div>
    )
  }

  const browseProducts = toCatalogBrowseClientProducts(scoped)
  const siteUrl = getSiteUrl()
  const jsonLdEntries = catalogBrowseDisplayEntries(browseProducts, filterState)

  return (
    <div>
      <div className="catalog-hero">
        <h1>{catalogCopy.h1}</h1>
        <p className="info-text catalog-hero-lead">
          <span>{formatRuInline(catalogCopy.lead)}</span>{" "}
          <Link href="/kids/catalog" className="catalog-hero-kids-link">
            {formatRuInline(catalogCopy.kidsLead)}{"\u00a0"}<span aria-hidden="true">→</span>
          </Link>
        </p>
      </div>

      <CatalogItemListJsonLd siteUrl={siteUrl} entries={jsonLdEntries} />
      <CatalogBrowseClient
        basePath="/catalog"
        initialState={filterState}
        snapshot={catalogBrowseSnapshot(browseProducts, filterState, jsonLdEntries)}
        promotionSlot={toClientPromotionSlot(promotionSlot)}
        showBespokeCta
        emptyCopy={{
          emptyFilteredTitle: catalogCopy.emptyFilteredTitle,
          emptyFilteredBody: catalogCopy.emptyFilteredBody,
        }}
        emptySecondaryHref="/bespoke/request"
        emptySecondaryLabel={actions.discussProject}
      />
      <CategoryLinks scope="main" products={scoped} />
      <RelatedModelLinks path="/catalog" />
    </div>
  )
}
