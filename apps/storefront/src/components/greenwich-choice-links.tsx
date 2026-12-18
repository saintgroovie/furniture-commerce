"use client"

import Link from "next/link"
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react"
import { greenwichChoiceHref } from "@/lib/greenwich-choice"

const Publish = createContext<((href: string) => void) | null>(null)
const Selected = createContext<string | null>(null)

export function GreenwichLinks({ children }: { children: ReactNode }) {
  const [link, setLink] = useState<string | null>(null)
  return <Publish.Provider value={setLink}><Selected.Provider value={link}>{children}</Selected.Provider></Publish.Provider>
}

export function useGreenwichChoiceLink(...args: Parameters<typeof greenwichChoiceHref>): string {
  const publish = useContext(Publish)
  const href = greenwichChoiceHref(...args)
  useLayoutEffect(() => {
    if (publish) publish(href)
  }, [href, publish])
  return href
}

export function GreenwichTitleLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const selected = useContext(Selected)
  return <Link className={className} href={selected ?? href}>{children}</Link>
}
