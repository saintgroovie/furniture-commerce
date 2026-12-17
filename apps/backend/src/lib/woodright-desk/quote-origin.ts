export function parseQuoteReference(raw: unknown): { reference: string } | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
      Object.keys(raw).some((key) => key !== "reference") ||
      typeof (raw as any).reference !== "string" ||
      !(raw as any).reference.trim() || (raw as any).reference.length > 500)
    throw Error("Укажите ссылку или номер согласованного расчёта, до 500 символов");
  return { reference: (raw as any).reference.trim() };
}

// Built only from a server-resolved published product and its actual variant.
export function quoteOrigin(product: any, variant: any, reference: string) {
  return {
    version: 1,
    product_id: product.id,
    variant_id: variant.id,
    product_title: product.title,
    variant_title: variant.title || "",
    variant_sku: variant.sku || "",
    classification: product.classification,
    reference,
  };
}
