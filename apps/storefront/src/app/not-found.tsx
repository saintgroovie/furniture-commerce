import Link from "next/link"
import { headers } from "next/headers"
import type { Metadata } from "next"
import { systemCopy } from "@/lib/woodright-copy"

export const metadata: Metadata = {
  title: systemCopy.notFound.title,
  robots: { index: false, follow: false, noarchive: true },
}

export default async function NotFound() {
  const legacyDesk =
    (await headers()).get("x-woodright-pathname") ===
    "/kollekcii/willie-winkie/stol-rabochiy-willie-winkie-ru-4"

  return (
    <div className="system-state" data-state="not_found">
      <p className="system-state-label">{systemCopy.notFound.label}</p>
      <h1 className="system-state-title">{systemCopy.notFound.title}</h1>
      <p className="system-state-text">
        {legacyDesk
          ? "Страница из прежнего каталога недоступна. Выберите стол из каталога или откройте коллекцию „Вилли Винки“."
          : systemCopy.notFound.body}
      </p>
      <div className="cta-group system-state-actions">
        <Link
          href={legacyDesk ? "/catalog/stoly" : "/catalog"}
          className="btn btn-primary"
        >
          {legacyDesk ? "Посмотреть столы" : systemCopy.notFound.ctaPrimary}
        </Link>
        <Link
          href={legacyDesk ? "/kids/catalog?collection=willie-winkie" : "/"}
          className="btn btn-secondary"
        >
          {legacyDesk ? "Коллекция Вилли Винки" : systemCopy.notFound.ctaSecondary}
        </Link>
      </div>
    </div>
  )
}
