import { greenwichCard } from "./greenwich-catalog"
import { qualifiedNativeFamily, qualifiedNativeDisplayEntries } from "./qualified-native-family"
import { buildDisplayGroupColorVariants } from "./card-color-media"
import { resolveCatalogCardPrice } from "./catalog-card-price"
import { getPrice } from "./format"
import { productCanonicalPath } from "./product-json-ld"
import { pdpCopy } from "./woodright-copy"

export type DisplayGroupAxis = "size" | "execution"

export type DisplayGroupMemberChip = {
  id: string
  label: string
  href: string
  isRepresentative: boolean
}

export type DisplayGroup = {
  familyKey?: string
  title?: string
  priceSuppressed?: boolean
  count: number
  minPrice: number | null
  hint?: string
  axis?: DisplayGroupAxis
  memberChips?: DisplayGroupMemberChip[]
}

export type DisplayEntry = {
  product: Record<string, unknown>
  displayGroup?: DisplayGroup
}

function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 19) return `${n} ${many}`
  if (mod10 === 1) return `${n} ${one}`
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`
  return `${n} ${many}`
}

function pluralizeSizes(n: number): string {
  return ruPlural(n, "размер", "размера", "размеров")
}

function pluralizeExecutions(n: number): string {
  return ruPlural(n, "исполнение", "исполнения", "исполнений")
}

export function formatGroupHint(count: number): string {
  return pluralizeSizes(count)
}

function productTitle(product: Record<string, unknown>): string {
  return typeof product.title === "string" ? product.title : ""
}

function hasFabricExecution(title: string): boolean {
  return title.toLowerCase().includes("с тканью")
}

/**
 * Size-axis groups may differ only by mattress size.
 * A fabric, footboard, or lift difference is another product.
 */
export function sizeAxisConstructionKey(title: string): string {
  const text = title.toLowerCase().replace(/ё/g, "е")
  const marks: string[] = []
  if (text.includes("без изножья")) marks.push("no-foot")
  if (text.includes("с тканью")) marks.push("fabric")
  if (text.includes("подъемн")) marks.push("lift")
  if (text.includes("трансформер")) marks.push("transformer")
  if (text.includes("приставн")) marks.push("side-crib")
  if (text.includes("без матраса")) marks.push("mattress-not-included")
  return marks.join("+")
}

/** Owner-locked Provence mattress groups (OD-PROVENCE-GROUP-UX-01=B). */
const EXECUTION_DISPLAY_GROUPS = new Set(["pv-15-bed", "pv-16-bed"])

function memberDisplayGroup(product: Record<string, unknown>): string | undefined {
  const meta = product.metadata as Record<string, unknown> | undefined
  const dg = meta?.display_group
  return typeof dg === "string" && dg ? dg : undefined
}

/**
 * Fabric/standard pairs for locked Provence groups only.
 * Other groups (Greenwich sizes, etc.) stay on the size axis.
 */
export function inferDisplayGroupAxis(
  members: Record<string, unknown>[]
): DisplayGroupAxis {
  const groups = new Set(
    members.map(memberDisplayGroup).filter((g): g is string => Boolean(g))
  )
  if (groups.size === 1 && EXECUTION_DISPLAY_GROUPS.has([...groups][0]!)) {
    return "execution"
  }
  return "size"
}

export function displayGroupMemberLabel(
  product: Record<string, unknown>,
  axis: DisplayGroupAxis
): string {
  const title = productTitle(product)
  if (axis === "execution") {
    return hasFabricExecution(title)
      ? pdpCopy.fabricChipWith
      : pdpCopy.fabricChipWithout
  }
  return title.trim() || "Вариант"
}

/**
 * Size chips inside one family show only what differs: the size from the
 * parenthetical plus its tail («90 × 200», «120 × 190 с тканью без изножья»),
 * else the labels minus the shared leading words. Falls back to full labels
 * when the short forms would collide or be empty.
 */
export function compactDisplayGroupChipLabels(labels: string[]): string[] {
  if (labels.length < 2) return labels
  const distinct = (out: string[]) => out.every(Boolean) && new Set(out).size === out.length

  const SIZE_PAREN = /\(([^()]*\d[^()]*)\)\s*(.*)$/u
  const bySize = labels.map((l) => {
    const m = l.match(SIZE_PAREN)
    return m ? `${m[1]!.trim()}${m[2] ? ` ${m[2].trim()}` : ""}` : ""
  })
  if (distinct(bySize)) return bySize

  const split = labels.map((l) => l.trim().split(/\s+/))
  let common = 0
  for (;;) {
    const word = split[0]![common]
    if (word == null || split.some((w) => w[common] !== word)) break
    common += 1
  }
  while (common > 0 && /^(с|со|без|на|для|под|по|из|и|в)$/iu.test(split[0]![common - 1]!)) common -= 1
  if (common === 0) return labels
  const out = split.map((words) =>
    words
      .slice(common)
      .join(" ")
      .replace(/^\(([^()]+)\)/u, "$1")
      .replace(/^[,\s]+/u, "")
      .trim()
  )
  return distinct(out) ? out : labels
}

export function displayGroupSelectorLabel(axis: DisplayGroupAxis): string {
  return axis === "execution"
    ? pdpCopy.fabricSelectorLabel
    : pdpCopy.sizeSelectorLabel
}

function sortDisplayGroupMembers(
  members: Record<string, unknown>[]
): Record<string, unknown>[] {
  return [...members].sort((a, b) => {
    const sa = (a.metadata as Record<string, unknown> | undefined)
      ?.display_group_sort as number | undefined
    const sb = (b.metadata as Record<string, unknown> | undefined)
      ?.display_group_sort as number | undefined
    return (sa ?? 99) - (sb ?? 99)
  })
}

/**
 * Collapses products that share `metadata.display_group` into a single
 * representative entry per group. Maintains original list order — the
 * grouped card appears at the position of the first group member.
 *
 * Products without `display_group` pass through unchanged.
 */
export function groupProductsForDisplay(
  products: Record<string, unknown>[]
): DisplayEntry[] {
  const prepared = qualifiedNativeDisplayEntries(products, product => resolveCatalogCardPrice(product))
  const groupMembers = new Map<string, Record<string, unknown>[]>()

  for (const { product: p, displayGroup } of prepared) {
    if (displayGroup || qualifiedNativeFamily(p)) continue
    const meta = p.metadata as Record<string, unknown> | undefined
    const dg = meta?.display_group as string | undefined
    if (dg) {
      if (!groupMembers.has(dg)) groupMembers.set(dg, [])
      groupMembers.get(dg)!.push(p)
    }
  }

  const seen = new Set<string>()
  const result: DisplayEntry[] = []

  for (const entry of prepared) {
    const p = entry.product
    if (entry.displayGroup || qualifiedNativeFamily(p)) { result.push(entry); continue }
    const meta = p.metadata as Record<string, unknown> | undefined
    const dg = meta?.display_group as string | undefined

    if (!dg) {
      result.push({ product: p })
      continue
    }

    if (seen.has(dg)) continue
    seen.add(dg)

    const members = sortDisplayGroupMembers(groupMembers.get(dg)!)
    const axis = inferDisplayGroupAxis(members)
    if (
      axis === "size" &&
      new Set(members.map((member) => sizeAxisConstructionKey(productTitle(member)))).size > 1
    ) {
      for (const member of members) result.push({ product: member })
      continue
    }

    const representative = members[0]
    const groupTitle =
      (representative.metadata as Record<string, unknown> | undefined)
        ?.display_group_title ?? representative.title

    const display_group_color_variants =
      buildDisplayGroupColorVariants(members) ?? undefined

    const prices = members
      .map((m) => resolveCatalogCardPrice(m).amount ?? (greenwichCard(m) ? null : getPrice(m)))
      .filter((v): v is number => v != null)

    const hint =
      axis === "execution"
        ? pluralizeExecutions(members.length)
        : pluralizeSizes(members.length)

    const memberChips: DisplayGroupMemberChip[] | undefined =
      axis === "execution" && members.length > 1
        ? members.map((m) => ({
            id: String(m.id ?? ""),
            label: displayGroupMemberLabel(m, axis),
            href: productCanonicalPath(m, String(m.id ?? "")),
            isRepresentative: m.id === representative.id,
          }))
        : undefined

    result.push({
      product: {
        ...representative,
        title: groupTitle,
        ...(display_group_color_variants
          ? { display_group_color_variants }
          : {}),
      },
      displayGroup: {
        count: members.length,
        minPrice: prices.length > 0 ? Math.min(...prices) : null,
        hint,
        axis,
        ...(memberChips ? { memberChips } : {}),
      },
    })
  }

  return result
}

/**
 * Other products in the same display_group (e.g. bed sizes or fabric pair).
 * `metadata.collection` is an operational pause key, not required to match.
 */
export function getDisplayGroupMembers(
  product: Record<string, unknown>,
  allProducts: Record<string, unknown>[]
): Record<string, unknown>[] {
  const m = product.metadata as Record<string, unknown> | undefined
  const dg = m?.display_group as string | undefined
  const id = product.id as string | undefined
  if (!dg || !id) return []

  const members = allProducts.filter((p) => {
    if ((p.id as string | undefined) === id) return false
    const pm = p.metadata as Record<string, unknown> | undefined
    return pm?.display_group === dg
  })

  return sortDisplayGroupMembers(members)
}
