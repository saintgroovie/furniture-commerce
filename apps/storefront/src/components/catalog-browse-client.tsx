"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from "react"
import { ProductCard } from "@/components/product-card"
import { PromotionCard } from "@/components/promotion-card"
import { CatalogFilterControls } from "@/components/catalog-filter-controls"
import { CopyLines } from "@/components/copy-lines"
import { HomeImg } from "@/components/home/home-img"
import { catalogEnrichment } from "@/lib/api/catalog-browse-enrichment"
import type { PromotionSlotPayload } from "@/lib/api/promotion-slot"
import type { CatalogBrowseSnapshot } from "@/lib/catalog-browse-snapshot"
import { catalogBrowseDisplayEntries, type CatalogBrowsePoolScope } from "@/lib/catalog-browse-pool"
import { shouldShowPromotionWindow } from "@/lib/promotion-window-placement"
import { buildCatalogHref } from "@/lib/catalog-filter-params"
import type { CatalogFilterState } from "@/lib/catalog-filters"
import { actions, catalogUiCopy, promotionCopy } from "@/lib/woodright-copy"
import { catalogCardAtfFlags } from "@/lib/catalog-atf"

export type CatalogBrowseCopy = {
  emptyFilteredTitle: string
  emptyFilteredBody: string[]
}

type Props = {
  basePath: "/catalog" | "/kids/catalog"
  initialState: CatalogFilterState
  snapshot: CatalogBrowseSnapshot
  poolScope: CatalogBrowsePoolScope
  kidsProductIds: string[]
  showBespokeCta?: boolean
  emptyCopy: CatalogBrowseCopy
  emptySecondaryHref?: string
  emptySecondaryLabel?: string
  promotionSlot?: PromotionSlotPayload | null
}

function Preview({ item, upgrade }: {
  item: CatalogBrowseSnapshot["tail"][number]
  upgrade?: CatalogBrowseSnapshot["head"][number]
}) {
  // Do not remove a focused link as the additional options arrive.
  const [focused, setFocused] = useState(false)
  if (upgrade && !focused) {
    return <ProductCard product={upgrade.product as never} displayGroup={upgrade.displayGroup} />
  }
  return (
    <div
      className="card product-card"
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
  poolScope,
  kidsProductIds,
  showBespokeCta = false,
  emptyCopy,
  emptySecondaryHref,
  emptySecondaryLabel,
  promotionSlot = null,
}: Props) {
  const router = useRouter()
  const resource = useMemo(
    () => catalogEnrichment(poolScope, kidsProductIds, snapshot.revision),
    [poolScope, kidsProductIds, snapshot.revision]
  )
  const pool = useSyncExternalStore(resource.subscribe, resource.snapshot, resource.server)
  // Keep one committed RSC result for the URL, facets, order and counts.
  // The optional read only upgrades previews to interactive cards.
  const enriched = useMemo(() => {
    if (!Array.isArray(pool)) return null
    const entries = catalogBrowseDisplayEntries(pool, initialState)
    return new Map(entries.map(entry => [String(entry.product.id), entry]))
  }, [pool, initialState])
  const displayEntries = useMemo(() => [
    ...snapshot.head,
    ...snapshot.tail,
  ], [snapshot])
  const poolStatus = snapshot.revision === null || (enriched && snapshot.tail.every(item => enriched.has(item.id)))
    ? "full" : pool === "loading" ? "atf" : "error"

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
            return <li key={entry.id}><Preview item={entry} upgrade={enriched?.get(entry.id)} /></li>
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
        {poolStatus === "error" && (
          <p role="status" className="info-text" data-catalog-pool-error="">
            Дополнительные варианты можно посмотреть в карточках товаров.{" "}
            <button className="catalog-search-btn" type="button" onClick={() => window.location.reload()}>
              {catalogUiCopy.poolRetry}
            </button>
          </p>
        )}
      </CatalogFilterControls>
    </div>
  )
}
