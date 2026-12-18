"use client"

/**
 * Cart UI: grouped Woodright / Woodright Kids rows, totals, checkout CTA.
 * Data: client-only via getCartIdFromSession + getCart / setLineQuantity / removeLineItem.
 * Kids grouping: `isKidsCartLineItem` on the cart payload (no catalog fan-out).
 *
 * Визуально страница переиспользует классы «Оформления заказа» / «Заявки на
 * расчёт» (bespoke-request-*): карточка слева со строками товаров (миниатюра
 * в выбранном исполнении + спецификация из line item metadata), aside справа
 * («Что дальше»). Группировка Woodright / Woodright Kids сохранена внутри
 * карточки как секции с прежними заголовками.
 */
import styles from "./audit-checkout.module.css"
import { cartProductHref } from "@/lib/greenwich-choice"
import { itemExecutionSpecs, itemThumbSrc, lineTotal, itemArticle } from "@/lib/cart/line-display"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { getCartIdFromSession, clearCartIdFromSession } from "@/lib/cart/session"
import { countCartItems, emitCartUpdated } from "@/lib/cart/cart-events"
import { getCart, setLineQuantity, removeLineItem, CART_NOT_FOUND } from "@/lib/api/cart"
import { formatRub } from "@/lib/format"
import { isKidsCartLineItem } from "@/lib/kids"
import { ChecklistIcon } from "@/components/bespoke-help-icons"
import { actions, cartCopy } from "@/lib/woodright-copy"
import { CopyLines } from "@/components/copy-lines"
import { flatCopy } from "@/lib/format-ru-copy"
import { presentBuyerCartLine } from "@/lib/product-title-presentation"

type CartViewState = "loading" | "empty" | "ready" | "mutating" | "error" | "invalid_state"

type CartSummaryProps = {
  onReturn?: (cart: Record<string, unknown> | null) => void
  /** Server-known empty vs loading: avoids SSR «Загружаем корзину…» with no cookie. */
  initialViewState?: Extract<CartViewState, "loading" | "empty">
}

function subscribeNoop() {
  return () => {}
}

function useIsClient() {
  return useSyncExternalStore(subscribeNoop, () => true, () => false)
}

function useSessionCartId() {
  return useSyncExternalStore(
    subscribeNoop,
    () => getCartIdFromSession(),
    () => null
  )
}

export function CartSummary({ onReturn, initialViewState = "loading" }: CartSummaryProps) {
  const isClient = useIsClient()
  const sessionCartId = useSessionCartId()
  const [cart, setCart] = useState<Record<string, unknown> | null>(null)
  const [viewState, setViewState] = useState<CartViewState>(initialViewState)
  const [resolvedCartId, setResolvedCartId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const lock = useRef(false)
  const [mutating, setMutating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isClient || !sessionCartId) {
      return
    }

    let cancelled = false
    getCart(sessionCartId)
      .then((data: { cart?: Record<string, unknown> }) => {
        if (cancelled) return
        setResolvedCartId(sessionCartId)
        const c = data.cart ?? null
        const items = (c?.items as unknown[]) ?? []
        if (c && c.id !== sessionCartId) throw new Error()
        if (!c || !Array.isArray(items) || items.length === 0) {
          setCart(null)
          setViewState("empty")
        } else {
          setCart(c)
          setViewState("ready")
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setResolvedCartId(sessionCartId)
        if (e instanceof Error && e.message === CART_NOT_FOUND) {
          clearCartIdFromSession()
          setCart(null)
          setViewState("invalid_state")
        } else {
          setError(flatCopy(cartCopy.loadError))
          setViewState("error")
        }
      })
    return () => {
      cancelled = true
    }
  }, [isClient, sessionCartId])

  const effectiveView: CartViewState = !isClient
    ? initialViewState
    : !sessionCartId
      ? viewState === "error" || viewState === "invalid_state"
        ? viewState
        : "empty"
      : resolvedCartId !== sessionCartId
        ? "loading"
        : viewState

  async function changeLine(cartId: string, lineId: string, quantity: number | null) {
    if (lock.current || getCartIdFromSession() !== cartId) return
    lock.current = true
    setMutating(true)
    setRemoving(null)
    setError(null)
    try {
      if (quantity === null) await removeLineItem(cartId, lineId)
      else await setLineQuantity(cartId, lineId, quantity)
    } catch {
      setError(quantity === null ? flatCopy(cartCopy.removeError) : "Не удалось подтвердить количество. Проверьте состав корзины.")
    }
    // A timed-out POST may have succeeded. Always reconcile before enabling checkout.
    try {
      const { cart: next } = await getCart(cartId)
      if (getCartIdFromSession() !== cartId) return
      if (next?.id !== cartId || !Array.isArray(next.items)) throw new Error()
      setCart(next)
      emitCartUpdated({ count: countCartItems(next) ?? 0 })
      setViewState(next.items.length ? "ready" : "empty")
      const actual = next.items.find((line: { id: string }) => line.id === lineId)
      if (quantity === null ? !!actual : actual?.quantity !== quantity) {
        setError("Изменение не подтверждено. Показан актуальный состав корзины.")
      } else setError(null)
    } catch {
      setError("Обновите страницу, чтобы сверить состав корзины.")
      setViewState("error")
    } finally {
      lock.current = false
      setMutating(false)
    }
  }

  const aside = (
    <aside className="bespoke-request-help">
      <div className="bespoke-request-help-section">
        <div className="bespoke-request-help-section-header">
          <span className="bespoke-request-help-icon">
            <ChecklistIcon />
          </span>
          <h2>{cartCopy.nextStepsTitle}</h2>
        </div>
        <ul className="bespoke-request-help-list">
          {cartCopy.nextStepsBullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      </div>
      <CopyLines className="page-caption" lines={cartCopy.asideCaption} />
    </aside>
  )

  function cardShell(state: string, children: React.ReactNode) {
    return (
      <div className={onReturn ? styles.inline : "bespoke-request-layout"}>
        <div className="bespoke-request-card" data-state={state}>
          {children}
        </div>
        {!onReturn && state !== "empty" && aside}
      </div>
    )
  }

  if (effectiveView === "loading") {
    return cardShell(
      "loading",
      <p className="info-text">Загружаем корзину…</p>
    )
  }

  if (effectiveView === "error") {
    return cardShell(
      "error",
      <>
        <p className="feedback-error">{error}</p>
        <p className="nav-links" style={{ marginTop: "0.75rem" }}>
          <Link href="/catalog">{actions.viewCatalog}</Link>
        </p>
      </>
    )
  }

  if (effectiveView === "invalid_state") {
    return cardShell(
      "invalid_state",
      <>
        <CopyLines className="bespoke-request-card-title" lines={cartCopy.invalidState} />
        <p className="nav-links" style={{ marginTop: "0.5rem" }}>
          <Link href="/catalog">{actions.viewCatalog}</Link>
          <Link href="/rooms">{actions.toRooms}</Link>
        </p>
      </>
    )
  }

  const cartId = getCartIdFromSession()
  const items = ((cart?.items as Array<Record<string, unknown>>) ?? [])
  if (!cartId || !cart || items.length === 0) {
    return cardShell(
      "empty",
      <>
        <p className="bespoke-request-card-title">{cartCopy.emptyTitle}</p>
        <CopyLines className="page-caption bespoke-request-card-caption" lines={cartCopy.emptyBody} />
        <p className="nav-links">
          {onReturn && (
            <button type="button" className="btn btn-secondary" disabled={mutating}
              onClick={() => onReturn(null)}>Вернуться к оформлению</button>
          )}
          <Link className="btn btn-primary" href="/catalog">{actions.viewCatalog}</Link>
          <Link href="/bespoke/request">{actions.discussProject}</Link>
        </p>
      </>
    )
  }

  const cartTotal =
    cart.total != null
      ? Number(cart.total)
      : items.reduce((sum, item) => {
          const qty = Number((item as { quantity?: number }).quantity ?? 1)
          const line = lineTotal(item, qty)
          return line != null ? sum + line : sum
        }, 0)

  const adultItems = items.filter((item) => !isKidsCartLineItem(item))
  const kidsItems = items.filter((item) => isKidsCartLineItem(item))

  function renderItem(item: Record<string, unknown>) {
    const lineId = String(item.id)
    const qty = Number((item as { quantity?: number }).quantity ?? 1)
    const thumbSrc = itemThumbSrc(item)
    const specs = itemExecutionSpecs(item)
    const article = itemArticle(item)
    const total = lineTotal(item, qty)
    const productHref = cartProductHref(item, specs)
    const presented = presentBuyerCartLine(item)
    return (
      <li key={lineId} className={`cart-line ${styles.line}`}>
        {thumbSrc ? (
          <span className="cart-line-thumb">
            <img src={thumbSrc} alt="" loading="lazy" />
          </span>
        ) : (
          <span className="cart-line-thumb cart-line-thumb-empty" aria-hidden="true" />
        )}
        <div className="cart-line-info">
          {onReturn || productHref === "#" ?
            <strong className="cart-line-title">{presented?.base_title || "Товар"}</strong> :
            <Link href={productHref} className="cart-line-title">{presented?.base_title || "Товар"}</Link>}
          {presented?.caption ? (
            <span className="cart-line-choice">{presented.caption}</span>
          ) : null}
          {(specs.length > 0 || article) && (
            <span className="cart-line-specs">
              {[
                ...specs.map((s) => `${s.label}: ${s.value}`),
                ...(article ? [`Арт. ${article}`] : []),
              ].join(" · ")}
            </span>
          )}
          <div className={styles.quantity} role="group" aria-label={`Количество · ${presented?.base_title ?? "Товар"} ${article ?? ""}`}>
            <button type="button" aria-label="Уменьшить на один" disabled={mutating || qty <= 1}
              onClick={() => changeLine(cartId, lineId, qty - 1)}>−</button>
            <span aria-live="polite">{qty} шт.</span>
            <button type="button" aria-label="Увеличить на один" disabled={mutating || !Number.isSafeInteger(qty + 1)}
              onClick={() => changeLine(cartId, lineId, qty + 1)}>+</button>
          </div>
          <span className="cart-line-qty-price">
            {total != null && !Number.isNaN(total) && (
              <>{formatRub(total)}</>
            )}
          </span>
        </div>
        <button
          type="button"
          className={styles.remove}
          aria-label={cartCopy.removeItemLabel}
          disabled={mutating}
          aria-expanded={removing === lineId}
          onClick={() => setRemoving(removing === lineId ? null : lineId)}
        >
          ×
        </button>
        {removing === lineId && <div className={styles.confirm}>
          <span>Убрать товар из корзины?</span>
          <button type="button" onClick={() => setRemoving(null)}>Отмена</button>
          <button type="button" onClick={() => changeLine(cartId, lineId, null)}>Убрать</button>
        </div>}
      </li>
    )
  }

  return cardShell(
    mutating ? "mutating" : "ready",
    <>
      <h2 className="bespoke-request-card-title">{cartCopy.formTitle}</h2>
      <CopyLines className="page-caption bespoke-request-card-caption" lines={cartCopy.formCaption} />

      <div className="cart-card-body">
        {adultItems.length > 0 && (
          <div className="cart-group">
            <h3 className="cart-section-title">Woodright</h3>
            <ul className="cart-lines">{adultItems.map(renderItem)}</ul>
          </div>
        )}

        {kidsItems.length > 0 && (
          <div className="cart-group">
            <h3 className="cart-section-title cart-section-title-kids">Детская</h3>
            <ul className="cart-lines">{kidsItems.map(renderItem)}</ul>
          </div>
        )}

        {cartTotal > 0 && !Number.isNaN(cartTotal) && (
          <div className="cart-total" aria-live="polite">
            <span>{cartCopy.total}</span>
            <span>{formatRub(cartTotal)}</span>
          </div>
        )}

        {mutating && <p className="note">{cartCopy.updating}</p>}
        {error && <div className="form-alert-error" role="alert">{error}</div>}

        {!mutating && (onReturn
          ? <button type="button" className="btn btn-primary bespoke-submit-btn" onClick={() => onReturn(cart)}>К оформлению</button>
          : <Link href="/checkout" className="btn btn-primary bespoke-submit-btn">{actions.checkout}</Link>)}
      </div>
    </>
  )
}
