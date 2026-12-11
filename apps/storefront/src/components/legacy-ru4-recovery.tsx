"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"
import { systemCopy } from "@/lib/woodright-copy"

/** Keep the route outlet and follow both initial SSR and client navigation. */
export function LegacyRu4Boundary({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname !== "/kollekcii/willie-winkie/stol-rabochiy-willie-winkie-ru-4") {
    return children
  }
  return (
    <div className="system-state" data-state="not_found">
      <p className="system-state-label">{systemCopy.notFound.label}</p>
      <h1 className="system-state-title">{systemCopy.notFound.title}</h1>
      <p className="system-state-text">
        Страница из прежнего каталога недоступна. Выберите стол из каталога или откройте коллекцию „Вилли Винки“.
      </p>
      <div className="cta-group system-state-actions">
        <Link href="/catalog/stoly" className="btn btn-primary">
          Посмотреть столы
        </Link>
        <Link href="/kids/catalog?collection=willie-winkie" className="btn btn-secondary">
          Коллекция Вилли Винки
        </Link>
      </div>
    </div>
  )
}
