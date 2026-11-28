import { parseCatalogFilterState, type CatalogSearchParams } from "./catalog-filter-params"
import { getProductCategoryKey } from "./catalog-filters"
export { CATEGORY_PAGES } from "./category-page-definitions"
import { CATEGORY_PAGES } from "./category-page-definitions"
export type CategoryPage = typeof CATEGORY_PAGES[number]
export type CategoryScope = "main" | "kids"
export function categoryPage(scope: CategoryScope, slug: string) {
  return CATEGORY_PAGES.find(row => row.scope === scope && row.slug === slug)
}
export function categoryProducts(products: Record<string, unknown>[], page: CategoryPage) {
  return products.filter(product => getProductCategoryKey(product) === page.slug)
}
export function categoryQuery(page: CategoryPage, query: CatalogSearchParams) {
  return { ...parseCatalogFilterState(query), category: [page.slug] }
}
export function nonemptyCategoryPages(scope: CategoryScope, products: Record<string, unknown>[]) {
  return CATEGORY_PAGES.filter(page => page.scope === scope && categoryProducts(products, page).length > 0)
}
