export function changeOrderLine(line, change) {
  if (
    (Object.hasOwn(change, "productId") &&
      change.productId !== line.productId) ||
    (Object.hasOwn(change, "variantId") && change.variantId !== line.variantId)
  )
    return {
      ...line,
      ...change,
      ...(Object.hasOwn(change, "productId") ? { variantId: "" } : {}),
      price: "",
      quoteConfirmed: false,
      dimensions: "",
      finish: "",
      configuration: "",
      customQuote: false,
      quoteReference: "",
    };
  const quoteChanged = ["quantity", "price", "dimensions", "finish", "configuration", "customQuote", "quoteReference"].some(
    (k) => Object.hasOwn(change, k) && change[k] !== line[k],
  );
  return {
    ...line,
    ...change,
    ...(quoteChanged ? { quoteConfirmed: false } : {}),
  };
}
export function quoteLinePayload(line) {
  return line.customQuote ? { quote: { reference: line.quoteReference.trim() } } : {};
}
export function revisionFormLines(input) {
  return (input || []).map((line) => ({
    key: crypto.randomUUID(), productId: line.productId, variantId: line.variantId || "",
    quantity: String(line.quantity), price: String(line.unitPriceMinor / 100),
    dimensions: line.specification?.dimensions || "", finish: line.specification?.finish || "",
    configuration: line.specification?.configuration || "", customQuote: Boolean(line.quote),
    quoteReference: line.quote?.reference || "", quoteConfirmed: false,
  }));
}
export function orderLineSpecification(line) {
  const values = Object.fromEntries(
    ["dimensions", "finish", "configuration"]
      .map((key) => [key, typeof line[key] === "string" ? line[key].trim() : ""])
      .filter(([, value]) => value),
  );
  return Object.keys(values).length ? { specification: values } : {};
}
export const invalidateOrderQuotes = (lines) =>
  lines.map((l) => ({ ...l, quoteConfirmed: false }));
export const orderBoardStages = (stages, orders) => [
  ...new Set([...stages, ...orders.map((o) => o.stage).filter(Boolean)]),
];
