import contract from "./greenwich-bed-json-ld-contract.json"
import type { GreenwichBedMatrixEntry } from "./greenwich-bed-media"

const parent = contract.identities.find(row => row.sku === "GR-12-1")!
type Spec = { label: string; value: string }
type Key = string | null | undefined
type Params = Pick<URLSearchParams, "getAll"> | Record<string, string | string[] | undefined>
type Choice = { headboard: string; wood: string; fabric: string }

export function readGreenwichChoice(params: Params | null, matrix?: readonly GreenwichBedMatrixEntry[] | null): Choice | null {
  if (!params || !matrix) return null
  const one = (key: string) => {
    const raw = typeof params.getAll === "function" ? params.getAll(key) : (params as Record<string, string | string[]>)[key]
    return Array.isArray(raw) ? (raw.length === 1 ? raw[0] : undefined) : raw
  }
  const headboard = one("headboard"), wood = one("wood"), fabric = one("fabric")
  if (!headboard || !wood || !fabric) return null
  const cells = matrix.filter(cell => cell.headboard_model === headboard && cell.frame_material === wood &&
    cell.fabric_upholstery === fabric && (!cell.combo_key || cell.combo_key === wood + "_" + fabric))
  return cells.length === 1 && cells[0].urls.some(url => url.trim())
    ? { headboard, wood, fabric } : null
}

export function greenwichChoiceHref(href: string, headboard: Key, wood: Key, fabric: Key): string {
  if (!headboard || !wood || !fabric || !href.startsWith("/product/" + parent.handle + "?")) return href
  const choice = readGreenwichChoice({ headboard, wood, fabric }, contract.matrix)
  if (!choice) return href
  const url = new URL(href, "https://example.invalid")
  const sizes = url.searchParams.getAll("variant")
  if (sizes.length !== 1 || !contract.identities.some(row => row.variant_id === sizes[0])) return href
  for (const [key, value] of Object.entries(choice)) url.searchParams.set(key, value)
  return url.pathname + url.search + url.hash
}

// Older carts persist the three public labels. Resolve only exact combinations;
// a missing/ambiguous label must never select an unrelated execution.
export function cartProductHref(item: Record<string, unknown>, specs: Spec[]) {
  const product = String(item.product_id ?? "")
  const variant = String(item.variant_id ?? "")
  if (!product) return "#"
  const fallback = "/product/" + encodeURIComponent(product) + (variant ? "?variant=" + encodeURIComponent(variant) : "")
  if (product !== parent.id || !contract.identities.some(row => row.variant_id === variant &&
      (!item.variant_sku || row.sku === item.variant_sku))) return fallback
  return greenwichSizeHref("/product/" + parent.handle + "?variant=" + encodeURIComponent(variant), specs)
}

export function greenwichSizeHref(href: string, specs: Spec[]) {
  if (!href.startsWith("/product/" + parent.handle + "?")) return href
  // The incoming URL describes the previous selection. Never carry it over
  // when a newer selection is incomplete, ambiguous or unavailable.
  const url = new URL(href, "https://example.invalid")
  const ids = url.searchParams.getAll("variant")
  if (ids.length !== 1 || !contract.identities.some(row => row.variant_id === ids[0])) return href
  for (const key of ["headboard", "wood", "fabric"]) url.searchParams.delete(key)
  const value = (label: string, dictionary: Record<string, string>) => {
    const found = specs.filter(spec => spec.label === label)
    if (found.length !== 1) return null
    return dictionary[found[0].value.trim().toLowerCase()]
  }
  return greenwichChoiceHref(url.pathname + url.search + url.hash,
    value("Изголовье", { "фрейм": "frame", "клауд": "cloud", "плейн": "plane" }),
    value("Дерево", { "светлое": "natural", "тёмное": "dark" }),
    value("Обивка", { "светло-серая": "beige", "сине-зелёная": "darkblue" }))
}
