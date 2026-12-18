import assert from "node:assert/strict"
import test from "node:test"
import contract from "./greenwich-bed-json-ld-contract.json"
import { applyCatalogFilters, buildAllCatalogFacets, sortDisplayEntries, type CatalogFilterState } from "./catalog-filters"
import { groupProductsForDisplay } from "./display-group"
import { toCatalogBrowseClientProduct } from "./catalog-browse-client-product"
import { resolveCatalogCardPrice } from "./catalog-card-price"
import { greenwichCard } from "./greenwich-catalog"
import { greenwichChoiceHref, greenwichSizeHref, cartProductHref, readGreenwichChoice } from "./greenwich-choice"
import { itemExecutionSpecs, lineTotal } from "./cart/line-display"
import { variantChipTarget } from "./buyer-variant-axis"
import { selectedBuyerVariantId } from "./opening-variant"
import { setLineQuantity } from "./api/cart"

test("Greenwich • matching SKU → finish → resize → cart return and quantity", async () => {
  const [small, parent] = contract.identities
  const fixture = {
    id: parent.id, handle: parent.handle, title: "Кровать Гринвич", status: "published",
    product_classification: { product_type: "CONFIGURABLE" },
    purchase: { sales_mode: "configurable_to_order", purchase_flow: "cart", can_purchase: true },
    metadata: {
      collection: "greenwich", category_handle: "krovati", display_group: "greenwich-bed",
      buyer_default_configuration: { variant_id: parent.variant_id, min_unit_price: 81100 },
    },
    variants: contract.identities.map((v, i) => ({
      id: v.variant_id, sku: v.sku,
      calculated_price: { calculated_amount: [71900, 81100, 89700, 94000, 110400][i], currency_code: "rub" },
    })),
  }
  const state: CatalogFilterState = { category: [], collection: [] }
  const other = { id: "other", title: "Другой товар", variants: [{ id: "other-item", prices: [{ amount: 76000 }] }] }
  for (const view of [fixture, toCatalogBrowseClientProduct(fixture)]) {
    const entries = (filters: Partial<CatalogFilterState>) =>
      groupProductsForDisplay(applyCatalogFilters([view], { ...state, ...filters }))
    const [all] = entries({})
    assert.equal(resolveCatalogCardPrice(all.product, all.displayGroup).amount, 71900)
    assert.equal(resolveCatalogCardPrice(all.product, all.displayGroup).prefix, "от ")
    assert.equal(entries({ priceMax: 71899 }).length, 0)
    for (const priceMax of [71900, 75000]) {
      const matches = entries({ priceMax })
      assert.equal(matches.length, 1)
      const [entry] = matches
      assert.equal(greenwichCard(entry.product)?.choice?.id, small.variant_id)
      assert.equal(resolveCatalogCardPrice(entry.product, entry.displayGroup).prefix, "")
      const facets = buildAllCatalogFacets([view], { ...state, priceMax })
      assert.equal(facets.categoryAllCount, 1)
      assert.equal(facets.collectionAllCount, 1)
      assert.equal(facets.categories[0].count, 1)
      assert.equal(facets.collections[0].count, 1)
      assert.deepEqual(facets.priceRange, { min: 71900, max: 110400 })
    }
    assert.equal(entries({ priceMin: 71901, priceMax: 81099 }).length, 0)
    assert.equal(entries({ priceMax: 75000, q: "GR-12-1" }).length, 0)
    const [large] = entries({ priceMin: 81100, priceMax: 81100, q: "gr-12-1" })
    assert.equal(greenwichCard(large.product)?.choice?.id, parent.variant_id)
    assert.equal(resolveCatalogCardPrice(large.product, large.displayGroup).amount, 81100)
    assert.equal(sortDisplayEntries([{ product: other }, all], "price_asc")[0], all)
    assert.equal(sortDisplayEntries([{ product: other }, large], "price_desc")[0], large)
  }
  for (const changed of [{ deleted_at: "removed" }, { purchase: { can_purchase: false } },
    { calculated_price: { calculated_amount: 1, currency_code: "usd" } }]) {
    const blocked = { ...fixture, variants: [{ ...fixture.variants[0], ...changed }, ...fixture.variants.slice(1)] }
    assert.equal(greenwichCard(toCatalogBrowseClientProduct(blocked))?.choice?.amount, 81100)
  }
  const discounted = { ...fixture, variants: [{ ...fixture.variants[0],
    calculated_price: { calculated_amount: 69900, currency_code: "rub" } }, ...fixture.variants.slice(1)] }
  assert.equal(greenwichCard(toCatalogBrowseClientProduct(discounted))?.choice?.amount, 69900)
  const start = "/product/" + parent.handle + "?variant=" + small.variant_id
  const choice = { headboard: "frame", wood: "natural", fabric: "darkblue" }
  const href = greenwichChoiceHref(start, choice.headboard, choice.wood, choice.fabric)
  const params = (link: string) => new URL(link, "https://fixture.invalid").searchParams
  assert.deepEqual(readGreenwichChoice(params(href), contract.matrix), choice)
  assert.equal(selectedBuyerVariantId(fixture, params(href).get("variant")!), small.variant_id)
  assert.equal(readGreenwichChoice(params(href + "&wood=dark"), contract.matrix), null)
  assert.equal(readGreenwichChoice({ ...choice, headboard: "cloud" }, contract.matrix), null)
  const item = {
    product_id: parent.id, variant_id: parent.variant_id, variant_sku: parent.sku, quantity: 2, total: 162200,
    metadata: { execution_specs: [
      { label: "Изголовье", value: "Фрейм" }, { label: "Дерево", value: "тёмное" },
      { label: "Обивка", value: "Сине-зелёная" },
    ] },
  }
  const specs = itemExecutionSpecs(item)
  const target = "/product/" + variantChipTarget(parent.handle, parent.variant_id, Object.fromEntries(params(href)))
  const resized = greenwichSizeHref(target, specs)
  assert.equal(params(resized).get("variant"), parent.variant_id)
  assert.deepEqual(readGreenwichChoice(params(resized), contract.matrix), { ...choice, wood: "dark" })
  assert.equal(params(greenwichSizeHref(target, specs.slice(1))).has("wood"), false)
  assert.equal(greenwichSizeHref("/product/other?variant=x", specs), "/product/other?variant=x")
  assert.equal(cartProductHref(item, specs), resized)
  assert.equal(lineTotal(item, 2), 162200)
  const original = globalThis.fetch
  const previous = process.env.MEDUSA_BACKEND_INTERNAL_URL
  const calls: unknown[] = []
  try {
    process.env.MEDUSA_BACKEND_INTERNAL_URL = "https://fixture.invalid"
    globalThis.fetch = async (input, init) => {
      calls.push([String(input), init?.method, JSON.parse(String(init?.body))])
      return new Response("{}")
    }
    await setLineQuantity("synthetic", "line", 2)
    await assert.rejects(setLineQuantity("synthetic", "line", 0))
    assert.deepEqual(calls, [["https://fixture.invalid/store/carts/synthetic/line-items/line", "POST", { quantity: 2 }]])
  } finally {
    globalThis.fetch = original
    if (previous === undefined) delete process.env.MEDUSA_BACKEND_INTERNAL_URL
    else process.env.MEDUSA_BACKEND_INTERNAL_URL = previous
  }
})
