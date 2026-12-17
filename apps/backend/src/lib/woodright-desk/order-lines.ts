import { DeskError } from "./commands";
import { confirmedLineSpecification } from "./order-specification";
import { quoteOrigin } from "./quote-origin";
const fail = (message: string, status = 400): never => { throw new DeskError(status, "ORDER_INVALID", message); };

export function buildOrderItems(input: any, products: any[], actor: string) {
  return input.lines.map((line: any) => {
          const product = products.find((p) => p.id === line.productId);
          const variant = product?.variants.find(
            (v: any) => v.id === line.variantId,
          );
          if (!product || product.status !== "published")
            fail("Выберите опубликованный товар");
          if (line.quote) {
            if (!["STANDARD", "CONFIGURABLE"].includes(product.classification) || !variant ||
                !line.specification || !line.quoteConfirmed || !input.notes)
              fail("Для индивидуального расчёта выберите исходный вариант, укажите изменения, примечание и подтвердите согласованную цену");
            const origin = quoteOrigin(product, variant, line.quote.reference);
            return {
              // Separate custom item: no native variant/stock linkage or catalogue price override.
              product_id: product.id,
              title: `${product.title} · Индивидуальное исполнение`,
              product_title: product.title,
              quantity: line.quantity,
              unit_price: line.unitPriceMinor / 100,
              requires_shipping: true,
              is_discountable: false,
              metadata: {
                woodright_request_id: input.requestId,
                agreed_specification: input.notes,
                quote_confirmed_by: actor,
                woodright_quote_origin: origin,
                woodright_specification: confirmedLineSpecification(line.specification, {
                  productId: product.id, variantId: null, quantity: line.quantity,
                  unitPriceMinor: line.unitPriceMinor, notes: input.notes, quoteOrigin: origin,
                }),
              },
            };
          }
          if (product.classification === "BESPOKE") {
            if (
              !line.quoteConfirmed ||
              !input.notes ||
              (line.variantId && !variant)
            )
              fail(
                "Подтвердите согласованную цену и опишите спецификацию изделия по проекту",
              );
            return {
              ...(variant
                ? { variant_id: variant.id }
                : {
                    product_id: product.id,
                    title: product.title,
                    product_title: product.title,
                  }),
              quantity: line.quantity,
              unit_price: line.unitPriceMinor / 100,
              requires_shipping: true,
              is_discountable: false,
              metadata: {
                woodright_request_id: input.requestId,
                agreed_specification: input.notes,
                quote_confirmed_by: actor,
                ...(line.specification ? {
                  woodright_specification: confirmedLineSpecification(line.specification, {
                    productId: line.productId,
                    variantId: line.variantId,
                    quantity: line.quantity,
                    unitPriceMinor: line.unitPriceMinor,
                    notes: input.notes,
                  }),
                } : {}),
              },
            };
          }
          if (line.specification)
            fail("Нестандартная спецификация доступна только для изделий «По проекту». Для каталожного изделия выберите существующий вариант");
          if (
            !["STANDARD", "CONFIGURABLE"].includes(product.classification) ||
            !variant
          )
            fail("Выберите существующий вариант изделия");
          const minor = Math.round(Number(variant.rub_price?.amount) * 100);
          if (
            !Number.isSafeInteger(minor) ||
            minor <= 0 ||
            minor !== line.unitPriceMinor
          )
            fail(
              "Цена варианта изменилась или недоступна. Обновите каталог и сверьте заказ",
              409,
            );
          return {
            variant_id: line.variantId,
            quantity: line.quantity,
            unit_price: minor / 100,
            is_discountable: false,
          };
        });
}

/** A saved revision is a separate approved technical/commercial agreement.
 * It never silently rewrites native order totals, stock, payments or existing invoices.
 */
export function revisionItems(input: any, products: any[], actor: string) {
  const items = buildOrderItems(input, products, actor);
  return items.map((item: any, index: number) => {
    const line = input.lines[index];
    const product = products.find((p) => p.id === line.productId);
    const variant = product.variants.find((v: any) => v.id === line.variantId);
    return {
      ...item,
      id: `revision_line_${index + 1}`,
      title: item.title || product.title,
      product_id: item.product_id || product.id,
      variant_title: item.metadata?.woodright_quote_origin ? "Индивидуальный расчёт" : variant?.title || "",
      variant_sku: item.metadata?.woodright_quote_origin ? "" : variant?.sku || "",
    };
  });
}
