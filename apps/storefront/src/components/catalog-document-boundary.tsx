"use client"

import { useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { LoadingBoundaryProvider } from "next/dist/client/components/layout-router"

/**
 * In Next 16.2.12 the root loading.tsx is passed to the child outlet by this
 * provider. For the initial catalog document, let the outlet wait for its
 * content instead of emitting a fallback that needs a script to replace it.
 * Keep the same tree through hydration and same-path filter changes.
 */
export function CatalogDocumentBoundary({
  entryPath,
  children,
}: {
  entryPath: "/catalog" | "/kids/catalog"
  children: ReactNode
}) {
  const pathname = usePathname()
  const [atEntry, setAtEntry] = useState(true)

  // The root layout persists. Retire the exception on the first path change
  // so subsequent client visits use the normal route loader, including Back.
  if (atEntry && pathname !== entryPath) {
    setAtEntry(false)
    return children
  }
  if (!atEntry) return children
  return <LoadingBoundaryProvider loading={null}>{children}</LoadingBoundaryProvider>
}
