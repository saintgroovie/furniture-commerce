import { productCanonicalPath } from "@/lib/product-json-ld"
import { formatRub } from "@/lib/format"
import { resolveCatalogCardPrice } from "@/lib/catalog-card-price"
import {
  getArticle,
  getBuyerFacingProductTitle,
  getCollectionLabel,
} from "@/lib/product-metadata"
import {
  collectExtraProductImageUrls,
  resolveStorefrontProductImageSrc,
} from "@/lib/product-images"
import { resolveHomeImageSrc } from "./home-image"

// Only the eight existing homepage tiles selected for canonical-link correction.
const canonicalHomeProductIds = new Set([
  "prod_01KM1QHNHNKSG173KZ6C2AZ5JR",
  "prod_01KM1QHNHNR5R4YZKQERDE8EZ6",
  "prod_01KM1QHNHPTNKR0E7T538427YJ",
  "prod_01KM1QHNHWH2M61Z8VR182RMJF",
  "prod_01KM1QHNHY2EE4PEMPKZ8YM3QZ",
  "prod_01KNTBXADXJVJEG9YNWFYXXGQV",
  "prod_01KNTBXADY06DZQTG915QFY9BW",
  "prod_01KNTBXADY87EJBJ40E55JCJBS",
])

/** Serializable product slice for homepage sections (no business logic). */
export type HomeProduct = {
  id: string
  handle: string | null
  title: string
  href: string
  img: string
  /** Second product shot for the hover cross-fade (may be null). */
  hoverImg: string | null
  /** Curated finish-variant shots the card slowly cycles through. */
  variantImgs: string[]
  priceLabel: string | null
  collectionLabel: string | null
  article: string | null
}

export function toHomeProduct(product: Record<string, unknown>): HomeProduct | null {
  const id = typeof product.id === "string" ? product.id : null
  const rawTitle = typeof product.title === "string" ? product.title : null
  const title = rawTitle
    ? getBuyerFacingProductTitle(product)
    : null
  const thumbRaw = typeof product.thumbnail === "string" ? product.thumbnail.trim() : ""
  if (!id || !title || !thumbRaw) return null
  const cardPrice = resolveCatalogCardPrice(product)
  const priceLabel =
    cardPrice.requestQuoteLabel ??
    (cardPrice.amount != null
      ? `${cardPrice.prefix}${formatRub(cardPrice.amount)}`
      : null)
  const extra = collectExtraProductImageUrls(product, thumbRaw)
  const resolveHome = (raw: string) => resolveHomeImageSrc(resolveStorefrontProductImageSrc(raw))
  return {
    id,
    handle: typeof product.handle === "string" ? product.handle : null,
    title,
    href: canonicalHomeProductIds.has(id) ? productCanonicalPath(product, id) : `/product/${id}`,
    img: resolveHome(thumbRaw),
    hoverImg: extra.length > 0 ? resolveHome(extra[0]) : null,
    variantImgs: [],
    priceLabel,
    collectionLabel: getCollectionLabel(product),
    article: getArticle(product),
  }
}

/** Pick products by handle in the given order; skip missing ones. */
export function pickByHandles(
  products: Record<string, unknown>[],
  handles: string[]
): HomeProduct[] {
  const byHandle = new Map<string, Record<string, unknown>>()
  for (const p of products) {
    const h = typeof p.handle === "string" ? p.handle : null
    if (h && !byHandle.has(h)) byHandle.set(h, p)
  }
  const out: HomeProduct[] = []
  for (const handle of handles) {
    const p = byHandle.get(handle)
    if (!p) continue
    const hp = toHomeProduct(p)
    if (hp) out.push(hp)
  }
  return out
}
