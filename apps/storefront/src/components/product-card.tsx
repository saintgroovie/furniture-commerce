import { GreenwichLinks, GreenwichTitleLink } from "./greenwich-choice-links"
import { greenwichCard } from "@/lib/greenwich-catalog"
import { PreparedPhotoProvider } from "@/components/prepared-photo-scope"
import { preparedCardPhotoScope } from "@/lib/prepared-photos"
import Link from "next/link"
import { qualifiedNativeCardChoiceCaption } from "@/lib/qualified-native-family"
import { formatRub } from "@/lib/format"
import { resolveCatalogCardPrice } from "@/lib/catalog-card-price"
import { resolveSalePrice } from "@/lib/sale-price"
import type { DisplayGroup } from "@/lib/display-group"
import { formatGroupHint } from "@/lib/display-group"
import { productCanonicalPath } from "@/lib/product-json-ld"
import {
  getCollectionLabel,
  getSubcollectionLabel,
  getArticle,
  getDimensions,
  formatDimensionsCompactLabeled,
  getBuyerFacingProductTitleLayout,
} from "@/lib/product-metadata"
import { OliverCardMediaSwitcher } from "@/components/oliver-card-media-switcher"
import { ProductCardMediaSwitcher } from "@/components/product-card-media-switcher"
import {
  buildIntraProductExecutionSelectors,
  collectSameExecutionExtraImageUrls,
  containCatalogCardExecutionSelectors,
  enrichCardColorVariantsWithCatalogExtras,
  finishLabelForProduct,
  cardThumbnailSrcFromProduct,
  hasPdpExecutionControls,
  isFabricFamilyOnlyUpholstery,
  isFabricFamilyUpholsteryKey,
  isUpholsteredProduct,
  type CardColorVariant,
  type CardExecutionSelectors,
} from "@/lib/card-color-media"
import {
  defaultGreenwichBedSelection,
  resolveGreenwichBedMedia,
} from "@/lib/greenwich-bed-media"
import {
  defaultGreenwichPaintSelection,
  resolveGreenwichPaintMedia,
} from "@/lib/greenwich-paint-media"
import {
  collectExtraProductImageUrls,
  mergeUniqueExtraUrls,
  resolveCardHeroAndNearDuplicateExtras,
  resolvePdpMediaBundle,
  resolveStorefrontProductImageSrc,
} from "@/lib/product-images"
import { productTypeBadgeLabels, pdpCopy, promotionCopy } from "@/lib/woodright-copy"

type Product = {
  id: string
  title: string
  description?: string
  handle?: string
  thumbnail?: string
  images?: unknown[]
  metadata?: Record<string, unknown>
  variants?: Array<{
    id?: string
    sku?: string
    calculated_price?: { calculated_amount?: number }
    prices?: Array<{ amount?: number }>
  }>
  product_classification?: { product_type?: string }
  /** UI-only: per-member color variants from display_group (listing). */
  display_group_color_variants?: CardColorVariant[]
}

const BADGE_LABELS = productTypeBadgeLabels

function cardThumbnailSrc(product: Product): string | null {
  const src = cardThumbnailSrcFromProduct(product as Record<string, unknown>)
  if (!src) return null
  return resolveStorefrontProductImageSrc(src)
}

export function ProductCard({
  product,
  displayGroup,
  priorityHero = false,
  atfHero = false,
}: {
  product: Product
  displayGroup?: DisplayGroup
  /** PERF-08: first above-fold card in the grid. */
  priorityHero?: boolean
  /** Additional first-screen cards: eager decode, not fetchpriority=high. */
  atfHero?: boolean
}) {
  const type =
    product.product_classification?.product_type ??
    (product as { custom_product_type?: { product_type?: string } }).custom_product_type?.product_type
  const badgeLabel = type ? BADGE_LABELS[type] : undefined

  const bed = greenwichCard(product as Record<string, unknown>)
  const cardPrice = resolveCatalogCardPrice(product as Record<string, unknown>, displayGroup)
  /* Native price-list sale only (backend-confirmed original); grouped cards
     show the group min price, so the strike-through applies to singles only. */
  const cardSale =
    !bed && displayGroup == null && cardPrice.requestQuoteLabel == null
      ? resolveSalePrice(product as Record<string, unknown>, cardPrice.amount)
      : null

  const collectionLabel = getCollectionLabel(product as Record<string, unknown>)
  const subcollectionLabel = getSubcollectionLabel(product as Record<string, unknown>)
  const article = bed?.choice?.sku ?? getArticle(product as Record<string, unknown>)
  // The merged parent's dimensions describe its opening size only.
  const dim = bed && article !== getArticle(product as Record<string, unknown>) ? null : getDimensions(product as Record<string, unknown>)
  /* PASS A: never render axis-caption span (`В × Ш × Г, см`). Values only.
     Partial axes keep abbreviated labels inside `values` (e.g. `В 90 · Ш 120`). */
  const dimLabeled = dim != null ? formatDimensionsCompactLabeled(dim) : null
  const dimDisplay =
    dimLabeled && dimLabeled.values.length > 0 ? dimLabeled.values : null
  const dimAria =
    dimDisplay == null
      ? null
      : dimLabeled!.caption === "В × Ш × Г, см"
        ? `${dimDisplay}, ${dimLabeled!.caption}`
        : `${dimDisplay} ${dimLabeled!.caption}`

  const contextParts = [collectionLabel, subcollectionLabel, article].filter(Boolean)
  const contextLine = contextParts.length > 0 ? contextParts.join(" · ") : null

  const handle = product.handle ?? ""
  const isOliver = handle.startsWith("ol-")
  const path = productCanonicalPath(product, String(product.id ?? ""))
  const productHref = bed?.choice ? path + "?variant=" + encodeURIComponent(bed.choice.id) : path
  const titleLayout = getBuyerFacingProductTitleLayout(product as Record<string, unknown>)
  const displayTitle = displayGroup?.title ?? titleLayout.text
  const choiceCaption = qualifiedNativeCardChoiceCaption(product as Record<string, unknown>, displayGroup, titleLayout.caption)
  const thumbSrc = cardThumbnailSrc(product)
  const mainSrcForCard = thumbSrc ?? ""

  const displayGroupVariants = Array.isArray(product.display_group_color_variants)
    ? product.display_group_color_variants
    : undefined

  const intraProductSelectors = buildIntraProductExecutionSelectors(
    product as Record<string, unknown>,
    mainSrcForCard
  )
  const hasCanonicalSelectors = hasPdpExecutionControls(intraProductSelectors)
  const mergedSelectors: CardExecutionSelectors =
    displayGroupVariants && displayGroupVariants.length > 0
      ? isUpholsteredProduct(product as Record<string, unknown>)
        ? {
            ...intraProductSelectors,
            ...(intraProductSelectors.upholstery ||
            intraProductSelectors.separateFabricRows
              ? {}
              : { upholstery: displayGroupVariants }),
            confidence: hasCanonicalSelectors
              ? intraProductSelectors.confidence
              : "heuristic",
          }
        : {
            ...intraProductSelectors,
            ...(intraProductSelectors.finish
              ? {}
              : {
                  finish: displayGroupVariants,
                  finishLabel: finishLabelForProduct(
                    product as Record<string, unknown>
                  ),
                }),
            confidence: hasCanonicalSelectors
              ? intraProductSelectors.confidence
              : "heuristic",
          }
      : intraProductSelectors
  /* PASS A: keep first fabric-family execution for hero/gallery scoping only.
     Selector UI uses contained selectors (no vertical fabric-family rows). */
  const mediaFabricDefault =
    mergedSelectors.separateFabricRows?.[0] ??
    (isFabricFamilyOnlyUpholstery(mergedSelectors.upholstery)
      ? mergedSelectors.upholstery?.[0]
      : mergedSelectors.upholstery?.find((v) => isFabricFamilyUpholsteryKey(v.key))) ??
    (isFabricFamilyOnlyUpholstery(mergedSelectors.finish)
      ? mergedSelectors.finish?.[0]
      : mergedSelectors.finish?.find((v) => isFabricFamilyUpholsteryKey(v.key)))
  const executionSelectors = containCatalogCardExecutionSelectors(
    mergedSelectors,
    product as Record<string, unknown>
  )

  const productRecord = product as Record<string, unknown>
  const headboardVariants = executionSelectors.headboard
  const upholsteryVariants = enrichCardColorVariantsWithCatalogExtras(
    executionSelectors.upholstery,
    productRecord
  )
  const woodVariants = enrichCardColorVariantsWithCatalogExtras(
    executionSelectors.wood,
    productRecord
  )
  const finishVariants = enrichCardColorVariantsWithCatalogExtras(
    executionSelectors.finish,
    productRecord
  )
  const finishLabel = executionSelectors.finishLabel ?? "Цвет"
  const greenwichBedMatrix = executionSelectors.greenwichBedMatrix
  const greenwichPaintMatrix = executionSelectors.greenwichPaintMatrix

  const bedDefaults =
    greenwichBedMatrix && greenwichBedMatrix.length > 0
      ? defaultGreenwichBedSelection(greenwichBedMatrix)
      : null
  const paintDefaults =
    greenwichPaintMatrix && greenwichPaintMatrix.length > 0
      ? defaultGreenwichPaintSelection(greenwichPaintMatrix)
      : null
  const matrixMedia =
    bedDefaults && greenwichBedMatrix
      ? resolveGreenwichBedMedia(
          greenwichBedMatrix,
          bedDefaults.headboard,
          bedDefaults.frameMaterial,
          bedDefaults.fabric
        )
      : paintDefaults && greenwichPaintMatrix
        ? resolveGreenwichPaintMedia(
            greenwichPaintMatrix,
            paintDefaults.frameMaterial,
            paintDefaults.paintFinish
          )
        : null

  const activeHeadboard = headboardVariants?.[0]
  const activeUpholstery = upholsteryVariants?.[0]
  const activeWood = woodVariants?.[0]
  const activeFinish = finishVariants?.[0]
  const isProvencePaintWood = executionSelectors.provencePaintWood === true

  const pickMain = (...candidates: Array<string | null | undefined>) => {
    for (const c of candidates) {
      const t = typeof c === "string" ? c.trim() : ""
      if (t) return t
    }
    return ""
  }
  const mainSrc = matrixMedia?.mainSrc
    ? matrixMedia.mainSrc
    : isProvencePaintWood
      ? mainSrcForCard
      : pickMain(
          activeHeadboard?.mainSrc,
          activeUpholstery?.mainSrc,
          mediaFabricDefault?.mainSrc,
          activeWood?.mainSrc,
          activeFinish?.mainSrc,
          mainSrcForCard
        )
  /* Prefer execution/matrix extras. Catalog projection often keeps urls:[main] only —
     then fill same-token siblings from product.images (never other finishes). */
  const scopedExecutionExtras = matrixMedia
    ? matrixMedia.extraSrcs
    : isProvencePaintWood && activeFinish != null
      ? activeFinish.extraSrcs
      : activeHeadboard != null
        ? activeHeadboard.extraSrcs
        : activeUpholstery != null
          ? activeUpholstery.extraSrcs
          : mediaFabricDefault != null
            ? mediaFabricDefault.extraSrcs
            : activeWood != null
              ? activeWood.extraSrcs
              : activeFinish != null
                ? activeFinish.extraSrcs
                : null
  const extraSrcs =
    scopedExecutionExtras != null && scopedExecutionExtras.length > 0
      ? scopedExecutionExtras
      : scopedExecutionExtras != null
        ? collectSameExecutionExtraImageUrls(
            productRecord,
            mainSrc,
            activeFinish?.key ??
              activeUpholstery?.key ??
              mediaFabricDefault?.key ??
              null
          )
        : mergeUniqueExtraUrls(mainSrcForCard, [
            collectExtraProductImageUrls(productRecord, mainSrcForCard),
          ])

  const storefrontBundle = resolvePdpMediaBundle(mainSrc, extraSrcs)
  // The gallery resolves derivatives once, retaining the exact original
  // extension for recovery when a WebP is unavailable.
  const { mainSrc: cardMainSrc, extraSrcs: cardExtraSrcs } =
    resolveCardHeroAndNearDuplicateExtras(
      storefrontBundle.mainSrc,
      storefrontBundle.extraSrcs,
      handle
    )

  const mediaBlock = isOliver ? (
    <OliverCardMediaSwitcher
      mainSrc={cardMainSrc}
      extraSrcs={cardExtraSrcs}
      headboardVariants={headboardVariants}
      upholsteryVariants={upholsteryVariants}
      woodVariants={woodVariants}
      finishVariants={finishVariants}
      finishLabel={finishLabel}
      href={productHref}
      title={displayTitle}
      priorityHero={priorityHero}
      atfHero={atfHero}
      productHandle={handle}
    />
  ) : (
    <ProductCardMediaSwitcher
      mainSrc={cardMainSrc}
      extraSrcs={cardExtraSrcs}
      headboardVariants={headboardVariants}
      upholsteryVariants={upholsteryVariants}
      woodVariants={woodVariants}
      finishVariants={finishVariants}
      finishLabel={finishLabel}
      productHandle={handle}
      greenwichBedMatrix={greenwichBedMatrix}
      greenwichPaintMatrix={greenwichPaintMatrix}
      href={productHref}
      alt={displayTitle}
      priorityHero={priorityHero}
      atfHero={atfHero}
    />
  )

  const BodyLink = bed ? GreenwichTitleLink : Link
  const card = (
    <div className="card product-card">
      <PreparedPhotoProvider scope={preparedCardPhotoScope(productRecord)}>{mediaBlock}</PreparedPhotoProvider>
      <div className="card-body">
      <BodyLink href={productHref} className="card-link">
        <div className="card-text-stack">
          {(contextLine || (displayGroup && displayGroup.count > 1)) && (
            <div className="card-context-row">
              {bed && bed.count > 1 && <span className="variant-hint">{formatGroupHint(bed.count)}</span>}
              {contextLine && <span className="card-context">{contextLine}</span>}
              {displayGroup &&
                displayGroup.count > 1 &&
                !(displayGroup.memberChips && displayGroup.memberChips.length > 1) && (
                <span className="variant-hint">
                  {displayGroup.hint ?? formatGroupHint(displayGroup.count)}
                </span>
              )}
            </div>
          )}
          <h3>{displayTitle}</h3>
          {choiceCaption ? <p className="card-choice">{choiceCaption}</p> : null}
          {dimDisplay != null && (
            <span className="card-dimensions" aria-label={dimAria ?? undefined}>
              {dimDisplay}
            </span>
          )}
          <div className="card-price-row">
            {cardPrice.requestQuoteLabel != null ? (
              <p className="price">{cardPrice.requestQuoteLabel}</p>
            ) : cardPrice.amount != null && cardSale ? (
              <p className="price price-sale">
                <span className="price-sale-now">
                  <span className="sr-only">{promotionCopy.nowPriceSr} </span>
                  {cardPrice.prefix}
                  {formatRub(cardSale.amount)}
                </span>
                <span className="price-sale-was">
                  <span className="sr-only">{promotionCopy.wasPriceSr} </span>
                  <s>{formatRub(cardSale.originalAmount)}</s>
                </span>
              </p>
            ) : cardPrice.amount != null ? (
              <p className="price">{cardPrice.prefix}{formatRub(cardPrice.amount)}</p>
            ) : null}
            {badgeLabel && <span className="badge">{badgeLabel}</span>}
          </div>
        </div>
      </BodyLink>
      {displayGroup?.memberChips && displayGroup.memberChips.length > 1 && (
        <div
          className="product-card-member-chips"
          role="group"
          aria-label={
            displayGroup.axis === "execution"
              ? pdpCopy.fabricSelectorLabel
              : pdpCopy.sizeSelectorLabel
          }
        >
          {displayGroup.memberChips.map((chip) =>
            chip.isRepresentative ? (
              <span
                key={chip.id}
                className="product-card-member-chip is-active"
                aria-current="true"
              >
                {chip.label}
              </span>
            ) : (
              <Link
                key={chip.id}
                href={chip.href}
                className="product-card-member-chip"
              >
                {chip.label}
              </Link>
            )
          )}
        </div>
      )}
      </div>
    </div>
  )
  return bed ? <GreenwichLinks key={productHref}>{card}</GreenwichLinks> : card
}
