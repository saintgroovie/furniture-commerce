import type { Metadata } from "next"
import { canonicalAlternates } from "@/lib/page-canonical"
import { seo } from "@/lib/woodright-copy"
import { BespokeHero } from "@/components/home/bespoke-hero"
import { BespokeBoundary } from "@/components/home/bespoke-boundary"
import { BespokeDirections } from "@/components/home/bespoke-directions"
import { BespokeProjects } from "@/components/home/bespoke-projects"
import { BespokeMaterials } from "@/components/home/bespoke-materials"
import { BespokeProcess } from "@/components/home/bespoke-process"
import { HomeRevealObserver } from "@/components/home/home-reveal-observer"

export const metadata: Metadata = {
  title: { absolute: seo.bespoke.title },
  description: seo.bespoke.description,
  openGraph: {
    title: seo.bespoke.title,
    description: seo.bespoke.description,
    url: "/bespoke",
  },
  ...canonicalAlternates("/bespoke"),
}

export default function BespokePage() {
  return (
    <>
      <div className="hp hp--bespoke bsp-hub">
        <HomeRevealObserver />
        <BespokeHero />
        <BespokeBoundary />
        <BespokeDirections />
        <BespokeProjects />
        <BespokeMaterials />
        <BespokeProcess />
      </div>
      {/* Preserve old links without adding a flex gap after the last section. */}
      <div
        id="bsp-final-title"
        aria-hidden="true"
        style={{ scrollMarginTop: "calc(var(--wr-header-h, 102px) + 47px)" }}
      />
    </>
  )
}
