import Link from "next/link"
import { getProduct } from "@/lib/api/products"
import { isBuyerPublicProductStatus } from "@/lib/buyer-publication"
import { buyerDefaultConfiguration, formatRub } from "@/lib/format"
import { buildMaterialTierOptions } from "@/lib/material-tiers"
import { verifiedOliverFacadeConfigurations } from "@/lib/oliver-facade-json-ld"
import { openingVariant } from "@/lib/opening-variant"
import { getBuyerFacingProductTitleLayout, getDimensions } from "@/lib/product-metadata"
import { isRequestQuoteProduct } from "@/lib/request-quote"
import { withVariantCapabilities } from "@/lib/sparse-variant-map"
import { variantRubPrice } from "@/lib/variant-rub-price"
import { isDirectCartPurchase, readProductPurchase } from "@/lib/woodright-order/purchase-contract"
import styles from "./oliver-recommendations.module.css"

type Product = Record<string, unknown>
type Props = {
  source: Product
  selectedId: string | null
  existing: { id: string; handle: string }[]
}

// Keep the two approved alternatives separate from the collection suggestions.
const sourceHandle = "ol-05-3"
const groups = [
  { heading: "Другие комоды", handles: ["ol-05-2", "ol-05-1"] },
  { heading: "Из коллекции Оливер", handles: ["ol-09-2", "ol-08-1"] },
] as const
const bedside = "ol-08-1"

function offer(product: Product, handle: string) {
  const meta = product.metadata as Product | undefined
  const purchase = readProductPurchase(product)
  const classification = (product.product_classification ?? product.custom_product_type) as Product | undefined
  if (product.handle !== handle || !isBuyerPublicProductStatus(product.status) ||
      typeof product.id !== "string" || !product.id.trim() ||
      meta?.collection !== "oliver" || meta.display_group ||
      !Array.isArray(product.variants) || product.variants.length !== (handle === bedside ? 2 : 1) ||
      !isDirectCartPurchase(purchase) || isRequestQuoteProduct(product) ||
      purchase?.sales_mode === "showroom_sample" || classification?.product_type === "BESPOKE") return null

  const variant = openingVariant(product)
  if (!variant || variant.deleted_at || typeof variant.id !== "string" || !variant.id.trim() ||
      typeof variant.sku !== "string" || variant.sku.toLowerCase() !== handle ||
      (variant.product_id != null && variant.product_id !== product.id)) return null

  let amount = variantRubPrice(variant)
  const opening = buyerDefaultConfiguration(product)
  if (amount == null || (opening.variantId && opening.variantId !== variant.id)) return null
  if (handle === bedside) {
    // Use the same three valid facade/material combinations and opening choice as the PDP.
    const choices = verifiedOliverFacadeConfigurations(product)
    if (!choices || choices[0]?.variantId !== variant.id || choices[0].sku !== "OL-08-1" ||
        !choices.every(c => c.variantId.trim() && c.material.price != null &&
          Number.isFinite(c.material.price) && c.material.price > 0) ||
        new Set(choices.map(c => c.variantId)).size !== 2 ||
        product.variants.some(v => v.deleted_at || (v.product_id != null && v.product_id !== product.id))) return null
    // The buyer selects a finish on the target page. No fixed price on the family link.
    amount = null
  } else if ((opening.minUnitPrice != null && opening.minUnitPrice !== amount) ||
      buildMaterialTierOptions(withVariantCapabilities(product, variant), amount)) return null

  const title = getBuyerFacingProductTitleLayout(product, {
    title: typeof variant.title === "string" ? variant.title : null,
    metadata: variant.metadata as Product | null | undefined,
    options: Array.isArray(variant.options) ? variant.options : undefined,
  }).text.trim()
  if (!title) return null
  return {
    id: product.id, variantId: variant.id, ids: product.variants.map(v => String(v.id)), handle, title, amount,
    sku: variant.sku.toUpperCase(), width: getDimensions(product, variant)?.width_mm,
    collectionId: product.collection_id,
  }
}

export async function OliverRecommendations({ source, selectedId, existing }: Props) {
  if (!Array.isArray(existing) || existing.some(item =>
    !item || typeof item !== "object" || Array.isArray(item) ||
    typeof item.handle !== "string" || !item.handle.trim() || item.handle !== item.handle.trim() ||
    typeof item.id !== "string" || !item.id.trim() || item.id !== item.id.trim()
  )) return null
  let current: ReturnType<typeof offer>
  try {
    current = offer(source, sourceHandle)
  } catch {
    return null
  }
  if (!current || current.variantId !== selectedId) return null
  const rows = await Promise.all(groups.map(async group => {
    const items: Array<NonNullable<ReturnType<typeof offer>> & { detail: string | null }> = []
    for (const handle of group.handles) {
      if (existing.some(item => item.handle.toLowerCase() === handle ||
          (handle === bedside && item.handle.toLowerCase() === "ol-08-2"))) continue
      try {
        const item = offer((await getProduct(handle)).product, handle)
        if (!item || item.id === current.id || item.ids.includes(current.variantId) ||
            existing.some(other => other.id === item.id) ||
            (item.collectionId ?? null) !== (current.collectionId ?? null)) continue
        let detail: string | null = null
        if (handle === "ol-05-2" || handle === "ol-05-1") {
          const width = handle === "ol-05-2" ? 1300 : 900
          if (current.width !== 760 || item.width !== width) continue
          detail = `Ширина ${width / 10} см · на ${(width - current.width) / 10} см шире`
        }
        items.push({ ...item, detail })
      } catch {
        // One unavailable product must not suppress the other recommendations.
      }
    }
    return { heading: group.heading, items }
  }))
  const all = rows.flatMap(row => row.items)
  const visible = rows.map(row => ({
    ...row,
    items: row.items.filter(item => !all.some(other => other !== item &&
      (other.id === item.id || other.ids.some(id => item.ids.includes(id))))),
  })).filter(row => row.items.length > 0)
  if (!visible.length) return null

  return (
    <div className={styles.list}>
      {visible.map(row => (
        <section key={row.heading}>
          <h2>{row.heading}</h2>
          {row.items.map(card => (
            <Link key={card.handle} href={`/product/${card.handle}`} prefetch={false} className={styles.item}>
              <strong>{card.title}</strong>
              <span className={styles.price}>
                {card.amount === null ? "Выбрать исполнение" : formatRub(card.amount)}
              </span>
              <small>{card.sku}{card.detail && <> · {card.detail}</>}</small>
            </Link>
          ))}
        </section>
      ))}
    </div>
  )
}
