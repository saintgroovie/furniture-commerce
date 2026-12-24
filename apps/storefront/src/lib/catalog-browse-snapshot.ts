import { createHash } from "node:crypto"
import { cardThumbnailSrcFromProduct } from "./card-color-media"
import { CATALOG_ATF_EAGER_COUNT } from "./catalog-atf"
import { resolveCatalogCardPrice } from "./catalog-card-price"
import { buildAllCatalogFacets, type CatalogFilterState } from "./catalog-filters"
import type { DisplayEntry } from "./display-group"
import { formatRub } from "./format"
import { greenwichCard } from "./greenwich-catalog"
import { productCanonicalPath } from "./product-json-ld"
import { getBuyerFacingProductTitleLayout } from "./product-metadata"

function preview({ product, displayGroup }: DisplayEntry) {
  const id = String(product.id)
  const path = productCanonicalPath(product, id)
  const choice = greenwichCard(product)?.choice
  const price = resolveCatalogCardPrice(product, displayGroup)
  return {
    id,
    href: choice ? path + "?variant=" + encodeURIComponent(choice.id) : path,
    title: displayGroup?.title ?? getBuyerFacingProductTitleLayout(product).text,
    image: cardThumbnailSrcFromProduct(product),
    price: price.requestQuoteLabel ?? (price.amount == null ? null : price.prefix + formatRub(price.amount)),
  }
}

// One server read. Send the first complete groups and only small link models
// for the remaining results. Never serialize the full variant/gallery pool.
export function catalogBrowseSnapshot(
  products: Record<string, unknown>[],
  state: CatalogFilterState,
  entries: DisplayEntry[]
) {
  const head = entries.slice(0, CATALOG_ATF_EAGER_COUNT)
  const tail = entries.slice(head.length).map(preview)
  return {
    facets: buildAllCatalogFacets(products, state),
    head,
    tail,
    // Independent of filters, sensitive to prices, eligibility, media and order.
    revision: tail.length ? createHash("sha256").update(JSON.stringify(products)).digest("hex") : null,
  }
}

export type CatalogBrowseSnapshot = ReturnType<typeof catalogBrowseSnapshot>
