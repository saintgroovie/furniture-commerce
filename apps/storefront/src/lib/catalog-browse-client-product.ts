import { greenwichPrices } from "./greenwich-catalog"
import { openingVariant } from "./opening-variant"
import { selectedPreparedPhotoScope } from "./prepared-photos"
import { qualifiedNativeFamily, nativeFamilyPriceProof } from "./qualified-native-family"
/**
 * W3e: compact browse view-model for CatalogBrowseClient / pool fetch.
 *
 * RSC ships ATF representatives only (`collectAtfBrowseProducts`). The full
 * pool is fetched in the browser from `/store/catalog-products`, then slimmed
 * here so a older Medusa process still drops fields the browse client never
 * reads (`status`).
 *
 * Caps must leave room for the card gallery strip
 * (`CARD_STRIP_IMAGE_PROBE_LIMIT` = 4) — hero-only (1) hid all extras.
 * Diversify by finish token so later swatches keep strip candidates.
 *
 * Greenwich paint matrix is sanitized before URL slim so mixed natural/dark
 * URLs under one declared frame still yield both wood chips on catalog cards.
 */

import { isBuyerPublicProductStatus } from "./buyer-publication"
import { sanitizeGreenwichPaintMatrix } from "./greenwich-paint-media"
import type { PromotionSlotPayload } from "./api/promotion-slot"

const CATALOG_BROWSE_MAX_IMAGES = 24
const CATALOG_BROWSE_MAX_IMAGES_PER_TOKEN = 5
const CATALOG_BROWSE_MAX_EXECUTION_URLS = 5

const META_ALLOW = new Set([
  "collection",
  "collection_label",
  "category_handle",
  "buyer_item_type",
  "buyer_item_type_source",
  "buyer_default_configuration",
  "material_tiers",
  "display_group",
  "display_group_sort",
  "display_group_title",
  "subcollection_label",
  "canonical_name",
  "dimensions",
  "dimensions_normalized",
  "finish_metadata_source",
  "finish_color_executions",
  "paint_finish_executions",
  "fabric_upholstery_executions",
  "frame_material_executions",
  "headboard_model_executions",
  "bed_execution_matrix",
  "greenwich_paint_execution_matrix",
  "execution_dimension_contract",
  "paint_finish_labels",
  "finish_color_labels",
  "fabric_upholstery_labels",
  "upholstery_color_labels",
  "frame_material_labels",
  "construction_tier_executions",
  "material_tier_executions",
  "construction_tier_labels",
  "material_tier_labels",
  "launch_mode",
  "request_quote",
  "request_quote_price_label",
  "price_mode",
  "storefront_section",
  "cart_group",
])

const EXECUTION_URL_KEYS = new Set([
  "finish_color_executions",
  "paint_finish_executions",
  "fabric_upholstery_executions",
  "frame_material_executions",
  "headboard_model_executions",
  "construction_tier_executions",
  "material_tier_executions",
  "bed_execution_matrix",
  "greenwich_paint_execution_matrix",
])

const BUYER_DEFAULT_KEEP = new Set([
  "min_unit_price",
  "original_min_unit_price",
  "material_execution_code",
  "material_execution_label",
  "material_price_multiplier",
  "variant_id",
  "color_multiplier",
])

const MATERIAL_TIER_KEEP = new Set([
  "key",
  "label_ru",
  "description_ru",
  "price_multiplier",
  "position",
])

const EXECUTION_ROW_KEEP = new Set([
  "key",
  "label",
  "urls",
  "swatch_hex",
  "swatch_image",
  "swatch_url",
  "swatch_type",
  "presentation",
  "frame_material",
  "paint_finish",
  "headboard_model",
  "fabric_upholstery",
  "combo_key",
])

function slimUrlList(urls: unknown): string[] | undefined {
  if (!Array.isArray(urls)) return undefined
  const out: string[] = []
  for (const u of urls) {
    if (typeof u !== "string") continue
    const t = u.trim()
    if (!t) continue
    out.push(t)
    if (out.length >= CATALOG_BROWSE_MAX_EXECUTION_URLS) break
  }
  return out
}

function slimExecutionEntries(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  return value.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry
    const o = entry as Record<string, unknown>
    const picked: Record<string, unknown> = {}
    for (const k of EXECUTION_ROW_KEEP) {
      if (k in o) picked[k] = o[k]
    }
    if ("urls" in picked) {
      const urls = slimUrlList(picked.urls)
      if (urls === undefined) delete picked.urls
      else picked.urls = urls
    }
    return picked
  })
}

/** Catalog/promo contract: keep BuyerDefaultConfiguration, drop unknown extras. */
function slimBuyerDefaultConfiguration(value: unknown): unknown {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return value
  }
  const e = value as Record<string, unknown>
  const slim: Record<string, unknown> = {}
  for (const k of BUYER_DEFAULT_KEEP) {
    if (k in e) slim[k] = e[k]
  }
  return slim
}

/** Keep card/PDP-fallback tier fields, including optional description_ru. */
function slimMaterialTiers(value: unknown): unknown {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return value
  }
  const out: Record<string, unknown> = {}
  for (const [code, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      out[code] = entry
      continue
    }
    const e = entry as Record<string, unknown>
    const slim: Record<string, unknown> = {}
    for (const k of MATERIAL_TIER_KEEP) {
      if (k in e) slim[k] = e[k]
    }
    out[code] = slim
  }
  return out
}

function projectMetadata(metadata: unknown): Record<string, unknown> | undefined {
  if (metadata == null || typeof metadata !== "object" || Array.isArray(metadata)) {
    return metadata as Record<string, unknown> | undefined
  }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(metadata as Record<string, unknown>)) {
    if (!META_ALLOW.has(k)) continue
    if (k === "material_tiers") {
      out[k] = slimMaterialTiers(v)
      continue
    }
    if (k === "buyer_default_configuration") {
      out[k] = slimBuyerDefaultConfiguration(v)
      continue
    }
    if (k === "greenwich_paint_execution_matrix") {
      out[k] = slimExecutionEntries(sanitizeGreenwichPaintMatrix(v))
      continue
    }
    out[k] = EXECUTION_URL_KEYS.has(k) ? slimExecutionEntries(v) : v
  }
  return out
}

function browseImageTokenKey(url: string): string {
  const base = (url.split("/").pop() ?? url).toLowerCase()
  const greenwich = base.match(
    /greenwich(?:[_-]dark)?[_-](grey-blue|darkblue|white|cacao|powder|cream|terracote|graphite|green|olive|capuchino|grey)(?:\d|[_\-.]|$)/
  )
  if (greenwich?.[1]) return greenwich[1]
  const color = base.match(/(?:^|[_-])color[_-]([a-z0-9-]+)/)
  if (color?.[1]) return color[1]
  const fabric = base.match(/(?:^|[_-])(?:fabric|upholstery)[_-]([a-z0-9-]+)/)
  if (fabric?.[1]) return fabric[1]
  return "_other"
}

function projectImages(images: unknown): Array<{ url: string }> {
  if (!Array.isArray(images)) return []
  const out: Array<{ url: string }> = []
  const perToken = new Map<string, number>()
  const seen = new Set<string>()
  for (const entry of images) {
    if (!entry || typeof entry !== "object") continue
    const url = (entry as { url?: unknown }).url
    if (typeof url !== "string" || !url.trim()) continue
    const trimmed = url.trim()
    if (seen.has(trimmed)) continue
    seen.add(trimmed)
    const token = browseImageTokenKey(trimmed)
    const used = perToken.get(token) ?? 0
    if (used >= CATALOG_BROWSE_MAX_IMAGES_PER_TOKEN) continue
    perToken.set(token, used + 1)
    out.push({ url: trimmed })
    if (out.length >= CATALOG_BROWSE_MAX_IMAGES) break
  }
  return out
}

function projectVariants(variants: unknown, sizes: ReturnType<typeof greenwichPrices>): Array<Record<string, unknown>> {
  if (!Array.isArray(variants)) return []
  return variants.map((variant) => {
    if (!variant || typeof variant !== "object") return {}
    const v = variant as Record<string, unknown>
    if (sizes) {
      // Validate currency and eligibility before dropping price rules from the DTO.
      const size = sizes.find(row => row.id === v.id)
      return { id: v.id, sku: v.sku, prices: size ? [{ amount: size.amount }] : [] }
    }
    const pricesRaw = v.prices
    const prices = Array.isArray(pricesRaw)
      ? pricesRaw
          .map((p) => {
            if (!p || typeof p !== "object") return null
            const amount = (p as { amount?: unknown }).amount
            return typeof amount === "number" ? { amount } : null
          })
          .filter((p): p is { amount: number } => p != null)
      : []
    const slim: Record<string, unknown> = { id: v.id, prices }
    if (typeof v.sku === "string") slim.sku = v.sku
    /* Native sale truth (price list) - keep only the amounts the card reads. */
    const cp = v.calculated_price
    if (cp && typeof cp === "object") {
      const c = cp as Record<string, unknown>
      if (
        typeof c.calculated_amount === "number" &&
        typeof c.original_amount === "number"
      ) {
        slim.calculated_price = {
          calculated_amount: c.calculated_amount,
          original_amount: c.original_amount,
          is_calculated_price_price_list: c.is_calculated_price_price_list === true,
        }
      }
    }
    return slim
  })
}

/** Compact product for CatalogBrowseClient (ATF RSC props + client pool). */
export function toCatalogBrowseClientProduct(
  product: Record<string, unknown>
): Record<string, unknown> {
  const opening = openingVariant(product)
  const preparedScope = selectedPreparedPhotoScope(product, typeof opening?.id === "string" ? opening.id : null)
  const classification = product.product_classification
  const family = qualifiedNativeFamily(product)
  const sizes = greenwichPrices(product)
  return {
    ...(sizes ? { status: product.status } : {}),
    // Only the explicit family allowlist needs these compact hydration guards.
    ...(family ? { status: product.status, qualified_family_price: nativeFamilyPriceProof(product) } : {}),
    // Explicit null preserves a rejected/empty scope after native image IDs drop.
    prepared_photo_scope: preparedScope,
    id: product.id,
    handle: product.handle,
    title: product.title,
    thumbnail: product.thumbnail,
    metadata: projectMetadata(product.metadata),
    images: projectImages(product.images),
    variants: projectVariants(product.variants, sizes),
    product_classification:
      classification && typeof classification === "object"
        ? {
            product_type: (classification as { product_type?: unknown })
              .product_type,
          }
        : classification,
  }
}

export function toCatalogBrowseClientProducts(
  products: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  return products
    .filter((product) => isBuyerPublicProductStatus(product.status))
    .map(toCatalogBrowseClientProduct)
}

/**
 * Promotion Window payload for the client island: same compact product
 * projection as the grid cards, so the promo card reads identical fields.
 * `null` / empty slot → `null` (grid renders without the card).
 */
export function toClientPromotionSlot(
  slot: PromotionSlotPayload | null | undefined
): PromotionSlotPayload | null {
  if (!slot || !slot.slot || slot.items.length === 0) return null
  const items = slot.items
    .filter((item) =>
      isBuyerPublicProductStatus(
        (item.product as { status?: unknown } | undefined)?.status
      )
    )
    .map((item) => ({
      ...item,
      product: toCatalogBrowseClientProduct(item.product),
    }))
  if (items.length === 0) return null
  return {
    slot: slot.slot,
    items,
  }
}
