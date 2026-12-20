import contract from "./greenwich-bed-json-ld-contract.json"
import { normalizeCatalogArticle } from "./catalog-article-search"
import { buyerDefaultConfiguration, pdpDisplayedPrice, priceOfVariant } from "./format"
import { isRequestQuoteProduct } from "./request-quote"
import { isDirectCartPurchase, readProductPurchase } from "./woodright-order/purchase-contract"

type Row = Record<string, unknown>
type Range = { q?: string; priceMin?: number; priceMax?: number }
type Choice = { id: string; sku: string; amount: number }
const owner = contract.identities.find(row => row.sku === "GR-12-1")!

// One merged parent, five exact native SKUs. Never infer membership from a title,
// a matching price or a retired handle. A slim DTO retains only verified amounts.
export function greenwichPrices(product: Row): Choice[] | null {
  if (product.id !== owner.id || product.handle !== owner.handle) return null
  const meta = product.metadata as Row | undefined
  const variants = product.variants
  if (meta?.display_group !== "greenwich-bed" || !Array.isArray(variants) ||
      variants.length !== contract.identities.length ||
      !contract.identities.every(row => variants.some(v => v?.id === row.variant_id && v.sku === row.sku))) return null
  if (product.status !== "published" || product.deleted_at || isRequestQuoteProduct(product) ||
      ("purchase" in product && !isDirectCartPurchase(readProductPurchase(product)))) return []
  const opening = buyerDefaultConfiguration(product)
  return variants.flatMap((v: Row) => {
    if (v.deleted_at ||
        ("purchase" in v && !isDirectCartPurchase(readProductPurchase(v)))) return []
    const id = String(v.id)
    const amount = pdpDisplayedPrice({
      selectedVariantId: id, selectedOwnPrice: priceOfVariant(v),
      openingVariantId: opening.variantId, openingConfiguredPrice: opening.minUnitPrice,
      selectedTierPrice: null,
    })
    return amount == null ? [] : [{ id, sku: String(v.sku), amount }]
  }).sort((a, b) => a.amount - b.amount || a.sku.localeCompare(b.sku))
}

export function greenwichMatches(product: Row, state: Range = {}) {
  const q = normalizeCatalogArticle(state.q ?? "")
  return greenwichPrices(product)?.filter(row =>
    (!q || row.sku === q) &&
    (state.priceMin == null || row.amount >= state.priceMin) &&
    (state.priceMax == null || row.amount <= state.priceMax)) ?? null
}

export function greenwichCard(product: Row) {
  const rows = greenwichPrices(product)
  if (!rows) return null
  const ids = product.greenwich_matching_ids
  const matching = Array.isArray(ids) ? rows.filter(row => ids.includes(row.id)) : rows
  return { choice: matching[0], count: matching.length }
}
