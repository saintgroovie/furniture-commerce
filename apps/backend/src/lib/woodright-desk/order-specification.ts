import { createHash } from "node:crypto";

// Free text records customer choices. No unit conversion, pricing or approval policy.
const limits = { dimensions: 500, finish: 2000, configuration: 2000 } as const;
const labels = { dimensions: "Размеры", finish: "Отделка и материалы", configuration: "Комплектация" } as const;
export type LineSpecification = Partial<Record<keyof typeof limits, string>>;

export function parseLineSpecification(raw: unknown): LineSpecification | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
      Object.keys(raw).some((key) => !Object.hasOwn(limits, key)))
    throw Error("Проверьте размеры, отделку и комплектацию позиции");
  const result: LineSpecification = {};
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const value = (raw as Record<string, unknown>)[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > limits[key])
      throw Error(`Поле «${labels[key]}» должно содержать не более ${limits[key]} символов`);
    if (value.trim()) result[key] = value.trim();
  }
  return Object.keys(result).length ? result : undefined;
}

export function orderLineIdentity(productId: string, variantId: string | null, specification?: LineSpecification) {
  const legacy = `${productId}:${variantId || ""}`;
  return specification ? `${legacy}:${JSON.stringify(specification)}` : legacy;
}

type Facts = {
  productId?: string | null;
  variantId?: string | null;
  quantity: number;
  unitPriceMinor: number;
  notes: string;
  quoteOrigin?: unknown;
};

function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}

function fingerprint(values: LineSpecification, facts: Facts, version: number) {
  const payload = {
    item: facts.variantId ? `variant:${facts.variantId}` : `product:${facts.productId}`,
    quantity: facts.quantity,
    unitPriceMinor: facts.unitPriceMinor,
    currency: "rub",
    notes: facts.notes,
    values,
    ...(facts.quoteOrigin ? { quoteOrigin: facts.quoteOrigin } : {}),
  };
  // v1 no-origin receipts keep their exact existing bytes. v2 custom quotes use
  // recursive canonical JSON, including origin and nested values, in both directions.
  return createHash("sha256").update(JSON.stringify(version === 2 ? canonical(payload) : payload)).digest("hex");
}

// Only called after the existing BESPOKE quote/price/notes validation succeeds.
// This is a change-detection receipt, not a signature or an independent client approval.
export function confirmedLineSpecification(values: LineSpecification, facts: Facts) {
  const version = facts.quoteOrigin ? 2 : 1;
  return { version, values, confirmed_fingerprint: fingerprint(values, facts, version) };
}

export function lineSpecificationView(item: any, notes: unknown, currency: unknown) {
  const receipt = item?.metadata?.woodright_specification;
  if (receipt === undefined) return { specification: null, specification_status: null };
  let values: LineSpecification | undefined;
  try { values = parseLineSpecification(receipt?.values); } catch { /* Show pending, never approved. */ }
  const quantity = Number(item?.quantity);
  const minor = item?.unit_price == null ? NaN : Math.round(Number(item.unit_price) * 100);
  const validFacts = currency === "rub" && typeof notes === "string" && Number.isSafeInteger(quantity) && quantity > 0 &&
    Number.isSafeInteger(minor) && minor > 0 &&
    (typeof item?.variant_id === "string" && Boolean(item.variant_id) ||
      typeof item?.product_id === "string" && Boolean(item.product_id));
  const hasOrigin = Boolean(item?.metadata?.woodright_quote_origin);
  // The flawed v1-origin format was never released. It cannot silently acquire
  // approval under a different algorithm; require renewed confirmation instead.
  const supported = receipt?.version === (hasOrigin ? 2 : 1);
  const confirmed = supported && values && validFacts &&
    receipt.confirmed_fingerprint === fingerprint(values, {
      productId: item.product_id, variantId: item.variant_id,
      quantity, unitPriceMinor: minor, notes: notes as string,
      ...(item.metadata?.woodright_quote_origin ? { quoteOrigin: item.metadata.woodright_quote_origin } : {}),
    }, receipt.version);
  return {
    specification: values || null,
    specification_status: confirmed ? "confirmed" : "needs_confirmation",
  };
}

// Closed production DTO: prices, contacts, actor IDs and arbitrary metadata never cross it.
export function productionOrderLine(item: any, notes: unknown, currency: unknown) {
  const origin = item?.metadata?.woodright_quote_origin;
  return {
    id: item.id,
    title: item.title,
    quantity: item.quantity,
    variant_title: origin ? `Индивидуальное исполнение · основа: ${typeof origin.variant_title === "string" ? origin.variant_title : "По расчёту"}` : item.variant_title,
    variant_sku: origin && typeof origin.variant_sku === "string" ? origin.variant_sku : item.variant_sku,
    ...lineSpecificationView(item, notes, currency),
  };
}
