import Link from "next/link"
import { nonemptyCategoryPages, type CategoryScope } from "@/lib/category-pages"

export function CategoryLinks({ scope, products }: { scope: CategoryScope; products: Record<string, unknown>[] }) {
  const pages = nonemptyCategoryPages(scope, products)
  const kids = scope === "kids"
  const basePath = kids ? "/kids/catalog" : "/catalog"

  return (
    <div className="catalog-directory">
      <nav aria-label="Разделы каталога" className="catalog-directory-roots">
        {/* A plain navigation clears the query and any local filter drafts. */}
        <a className="catalog-directory-all" href={basePath}>
          {kids ? "Все детские товары без фильтров" : "Все товары без фильтров"}
        </a>
        <Link href={kids ? "/catalog" : "/kids/catalog"}>
          {kids ? "Каталог для дома" : "Детский каталог"}
        </Link>
      </nav>
      {pages.length > 0 && (
        <nav aria-label="Категории каталога" className="catalog-category-links">
          <span className="catalog-directory-label">
            {pages.length === 1 ? "Популярная категория" : "Популярные категории"}
          </span>
          {pages.map(page => (
            <Link key={page.path} href={page.path}>
              {page.h1.replace(" Woodright", "").replace("Детские кровати", "Кровати")}
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
