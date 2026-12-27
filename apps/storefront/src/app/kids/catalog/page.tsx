import { RelatedModelLinks } from "@/components/related-model-links"
import { CategoryLinks } from "@/components/category-links"
import Link from "next/link"
import type { Metadata } from "next"
import { catalogBrowseSnapshot } from "@/lib/catalog-browse-snapshot"
import { CatalogBrowseClient } from "@/components/catalog-browse-client"
import { CatalogItemListJsonLd } from "@/components/catalog-item-list-json-ld"
import { getSiteUrl } from "@/lib/api/base"
import { getCatalogProducts } from "@/lib/api/products"
import { toCatalogBrowseClientProducts } from "@/lib/catalog-browse-client-product"
import {
  catalogBrowseDisplayEntries,
  scopeCatalogBrowsePool,
} from "@/lib/catalog-browse-pool"
import {
  fetchKidsRoomSetMembership,
  resolveKidsProducts,
} from "@/lib/kids"
import { buildCatalogHref, parseCatalogFilterState } from "@/lib/catalog-filter-params"
import { actions, kidsCatalogCopy, seo } from "@/lib/woodright-copy"
import { pageTitle } from "@/lib/page-title"
import { CopyLines } from "@/components/copy-lines"
import { canonicalAlternates } from "@/lib/page-canonical"

export const metadata: Metadata = {
  title: pageTitle(seo.kidsCatalog.title),
  description: seo.kidsCatalog.description,
  openGraph: {
    title: seo.kidsCatalog.title,
    description: seo.kidsCatalog.description,
    url: "/kids/catalog",
  },
  ...canonicalAlternates("/kids/catalog"),
}

export default async function KidsCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolvedSearchParams = await searchParams
  const filterState = parseCatalogFilterState(resolvedSearchParams)

  let scoped: Array<Record<string, unknown>> = []

  try {
    const membership = fetchKidsRoomSetMembership()
    const [storeData] = await Promise.all([
      getCatalogProducts({
        async selectProducts(storeProducts) {
          const { ids } = await resolveKidsProducts({ storeProducts, membership: await membership })
          return scopeCatalogBrowsePool(storeProducts, "kids", Array.from(ids))
        },
      }),
      membership,
    ])
    if (!Array.isArray(storeData.products)) throw new Error("Malformed catalog")
    scoped = storeData.products
  } catch {
    return (
      <div data-state="error">
        <div className="catalog-hero">
          <h1>{kidsCatalogCopy.h1}</h1>
          <CopyLines className="info-text" lines={kidsCatalogCopy.loadError} />
        </div>
        <div className="nav-links" style={{ marginTop: "1rem" }}>
          <a href={buildCatalogHref("/kids/catalog", filterState)}>Повторить загрузку</a>
          <Link href="/kids">В детскую секцию</Link>
        </div>
      </div>
    )
  }

  if (scoped.length === 0) {
    return (
      <div data-state="empty">
        <div className="catalog-hero">
          <h1>{kidsCatalogCopy.h1}</h1>
        </div>
        <div className="status-message">
          <p style={{ fontWeight: 500 }}>{kidsCatalogCopy.emptyTitle}</p>
          <CopyLines lines={kidsCatalogCopy.emptyBody} />
          <div
            className="nav-links nav-links-center"
            style={{ marginTop: "1rem" }}
          >
            <Link href="/kids/rooms">Готовые комнаты</Link>
            <Link href="/bespoke/request">{actions.discussProject}</Link>
          </div>
        </div>
      </div>
    )
  }

  const browseProducts = toCatalogBrowseClientProducts(scoped)
  const siteUrl = getSiteUrl()
  const jsonLdEntries = catalogBrowseDisplayEntries(browseProducts, filterState)

  return (
    <div>
      <div className="catalog-hero">
        <h1>{kidsCatalogCopy.h1}</h1>
        <CopyLines className="info-text" lines={kidsCatalogCopy.lead} />
      </div>

      <CatalogItemListJsonLd
        siteUrl={siteUrl}
        entries={jsonLdEntries}
      />
      <CatalogBrowseClient
        basePath="/kids/catalog"
        initialState={filterState}
        snapshot={catalogBrowseSnapshot(browseProducts, filterState, jsonLdEntries)}
        showBespokeCta
        emptyCopy={{
          emptyFilteredTitle: kidsCatalogCopy.emptyTitle,
          emptyFilteredBody: kidsCatalogCopy.emptyBody,
        }}
      />
      <CategoryLinks scope="kids" products={scoped} />
      <RelatedModelLinks path="/kids/catalog" />
    </div>
  )
}
