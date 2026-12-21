"use client"

import * as React from "react"
import Link from "next/link"
import { greenwichSizeHref } from "@/lib/greenwich-choice"
import {
  materialCodeForProduct,
  usePdpMaterialSelection,
} from "@/lib/cart/pdp-material-selection"
import {
  gateMatchesProduct,
  usePdpPurchaseGate,
} from "@/lib/cart/pdp-selection"
import type { MaterialTierOption } from "@/lib/material-tiers"
import {
  resolveConfiguredUnitPrice,
  resolveFinishColorMultiplier,
} from "@/lib/finish-color-premium"
import { formatRub } from "@/lib/format"
import { pdpCopy } from "@/lib/woodright-copy"

export type PdpSizeChip = {
  id: string
  label: string
  /** Canonical sibling URL (`/product/<handle>`); falls back to the id route. */
  href?: string
  /** Full-solid (base) RUB price of the chip's product; null → no price shown. */
  basePrice: number | null
  isCurrent: boolean
  /**
   * Tiers of this chip's own SKU. When set, the chip price uses these
   * instead of the SKU currently open on the page.
   */
  materialTiers?: MaterialTierOption[] | null
}

type Props = {
  /** Handle/id of the product whose PDP renders the chips. */
  productKey: string
  /** Pre-sorted by display_group_sort on the server. */
  chips: PdpSizeChip[]
  /**
   * Material tiers of the current product. Sibling products in one display
   * group share the same normalized tier set, so the selected multiplier
   * applies to every chip price — matching what each sibling PDP would show.
   */
  materialTiers: MaterialTierOption[] | null
  /** Legal material carried by a sparse sibling URL when no dropdown is mounted. */
  initialMaterialCode?: string
  /** request_quote products keep the «от … ₽» reference-price shape. */
  requestQuote: boolean
  /** Heading for the chip row. Default: size. Fabric pairs use «Ткань». */
  selectorLabel?: string
  /** Keep the material when navigating between the two verified desk SKUs. */
  preserveMaterialInHref?: boolean
}

/**
 * Size selector chips whose prices follow material × color on the PDP — the
 * big price block and the chips must never show conflicting numbers.
 */
export function PdpSizeChips({
  productKey,
  chips,
  materialTiers,
  initialMaterialCode,
  requestQuote,
  selectorLabel = pdpCopy.sizeSelectorLabel,
  preserveMaterialInHref = false,
}: Props) {
  const materialSelection = usePdpMaterialSelection()
  const gate = usePdpPurchaseGate()
  const gateOk = gateMatchesProduct(gate, productKey)

  const selectedCode = materialCodeForProduct(materialSelection, productKey) ?? initialMaterialCode
  const colorMultiplier = gateOk
    ? resolveFinishColorMultiplier(gate.finishKey, gate.standardFinishKey)
    : 1

  const priceLabelFor = (
    basePrice: number | null,
    isCurrent: boolean,
    chipTiers: MaterialTierOption[] | null | undefined
  ): string | null => {
    if (basePrice == null) return null
    const tiers = chipTiers === undefined ? materialTiers : chipTiers
    let materialMultiplier = 1
    if (tiers && tiers.length > 0) {
      const tier = tiers.find((item) => item.code === selectedCode) ?? tiers[0]
      materialMultiplier = tier.multiplier
    }
    /* A finish on this SKU must not inflate a sibling chip. Navigation
       resets the finish, and the sibling may not offer it. */
    const appliedColorMultiplier = isCurrent ? colorMultiplier : 1
    const amount = !tiers?.length && appliedColorMultiplier === 1
      ? basePrice : resolveConfiguredUnitPrice(
      basePrice,
      materialMultiplier,
      appliedColorMultiplier
    )
    return requestQuote ? `от ${formatRub(amount)}` : formatRub(amount)
  }

  const current = chips.find((c) => c.isCurrent)
  const hrefFor = (chip: PdpSizeChip): string => {
    const target = chip.href ?? `/product/${chip.id}`
    const href = gateOk && gate.requiresSelection
      ? greenwichSizeHref(target, gate.complete && gate.combinationAvailable ? gate.specs : [])
      : target
    if (!preserveMaterialInHref || !selectedCode || !materialTiers?.some((tier) => tier.code === selectedCode)) return href
    const url = new URL(href, "https://relative.invalid")
    if (!url.searchParams.has("variant")) return href
    url.searchParams.set("material", selectedCode)
    return `${url.pathname}${url.search}${url.hash}`
  }

  return (
    <div className="pdp-size-selector" role="group" aria-label={selectorLabel}>
      <span className="pdp-option-heading">
        <span className="pdp-option-heading-label">{selectorLabel}</span>
        <span className="pdp-option-heading-sep" aria-hidden="true">
          {" - "}
        </span>
        <span className="pdp-option-heading-value">{current?.label}</span>
      </span>
      <div className="pdp-size-chip-row">
        {chips.map((chip) => {
          const priceLabel = priceLabelFor(chip.basePrice, chip.isCurrent, chip.materialTiers)
          return chip.isCurrent ? (
            <span key={chip.id} className="pdp-size-chip is-active" aria-current="true">
              <span className="pdp-size-chip-label">{chip.label}</span>
              {priceLabel != null && (
                <span className="pdp-size-chip-price">{priceLabel}</span>
              )}
            </span>
          ) : (
            <Link key={chip.id} href={hrefFor(chip)} className="pdp-size-chip">
              <span className="pdp-size-chip-label">{chip.label}</span>
              {priceLabel != null && (
                <span className="pdp-size-chip-price">{priceLabel}</span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
