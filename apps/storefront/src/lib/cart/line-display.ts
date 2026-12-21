import { resolveStorefrontProductImageSrc } from "@/lib/product-images"
import { pdpCopy } from "@/lib/woodright-copy"

type ExecutionSpec = { label: string; value: string }

/** Миниатюра: фото выбранного исполнения из metadata, иначе — thumbnail товара.
    Всегда через resolveStorefrontProductImageSrc: Medusa хранит пути вида
    `/static/…` (или абсолютные `:9000/static/…`) — на origin :3002 они не
    существуют, их нужно переписать в same-origin `/product-static/…`. */
export function itemThumbSrc(item: Record<string, unknown>): string | null {
  const meta = (item.metadata ?? {}) as Record<string, unknown>
  const fromExecution = meta.execution_image
  if (typeof fromExecution === "string" && fromExecution.trim()) {
    return resolveStorefrontProductImageSrc(fromExecution.trim())
  }
  const thumb = item.thumbnail
  if (typeof thumb === "string" && thumb.trim()) {
    return resolveStorefrontProductImageSrc(thumb.trim())
  }
  return null
}

/** Спецификация исполнения («Исполнение: …», «Цвет: Молочный») из metadata. */
export function itemExecutionSpecs(item: Record<string, unknown>): ExecutionSpec[] {
  const meta = (item.metadata ?? {}) as Record<string, unknown>
  const raw = meta.execution_specs
  const specs = (Array.isArray(raw) ? raw : []).filter(
    (s): s is ExecutionSpec =>
      s != null &&
      typeof s === "object" &&
      typeof (s as ExecutionSpec).label === "string" &&
      typeof (s as ExecutionSpec).value === "string"
  )
  /* Материальное исполнение: сервер пишет авторитетный label в line metadata —
     показываем его, даже если специфика PDP не попала в execution_specs. */
  const materialLabel = meta.material_execution_label
  if (
    typeof materialLabel === "string" &&
    materialLabel.trim() &&
    !specs.some((s) => s.label === pdpCopy.materialTierLabel)
  ) {
    return [{ label: pdpCopy.materialTierLabel, value: materialLabel.trim() }, ...specs]
  }
  return specs
}

export function lineTotal(item: Record<string, unknown>, qty: number): number | null {
  const total = (item as { total?: number }).total
  if (total != null) return Number(total)
  const subtotal = (item as { subtotal?: number }).subtotal
  if (subtotal != null) return Number(subtotal)
  const unitPrice = (item as { unit_price?: number }).unit_price
  if (unitPrice != null) return Number(unitPrice) * qty
  return null
}

export function itemArticle(item: Record<string, unknown>): string | null {
  const sku = (item as { variant_sku?: string }).variant_sku
  return typeof sku === "string" && sku.trim() ? sku.trim() : null
}
