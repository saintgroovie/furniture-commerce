import Link from "next/link"

type ModelLinkGroup = { title: string; links: { label: string; href: string }[] }

// Editorial links supplement the catalogue; they do not alter its product pool or filters.
const groupsByPath: Record<string, ModelLinkGroup[]> = {
  "/catalog/shkafy": [
    {
      "title": "Стеллажи для книг и хранения",
      "links": [
        {
          "label": "Широкий стеллаж Кантри",
          "href": "/product/co-62-1"
        },
        {
          "label": "Узкий стеллаж Кантри с ящиком",
          "href": "/product/co-62-3"
        },
        {
          "label": "Стеллаж для книг Оливер",
          "href": "/product/ol-62-1"
        },
        {
          "label": "Стеллаж для книг Прованс",
          "href": "/product/pv-62-1"
        }
      ]
    },
    {
      "title": "Для модульных шкафов Мончелси",
      "links": [
        {
          "label": "Открытая угловая секция Мончелси (модуль)",
          "href": "/product/mnm-62-1"
        }
      ]
    }
  ],
  "/catalog/komody": [
    {
      "title": "Навесные зеркала над комодом",
      "links": [
        {
          "label": "Навесное зеркало Гринвич",
          "href": "/product/greenwich-gr-09-1-mirror"
        },
        {
          "label": "Навесное зеркало Мончелси",
          "href": "/product/mnm-09-1"
        },
        {
          "label": "Овальное навесное зеркало Оливер",
          "href": "/product/ol-08-1-mirror"
        },
        {
          "label": "Навесное зеркало Прованс",
          "href": "/product/pv-09-1"
        }
      ]
    },
    {
      "title": "Настольное зеркало",
      "links": [
        {
          "label": "Настольное зеркало Мончелси",
          "href": "/product/mnm-09-3"
        }
      ]
    }
  ],
  "/catalog/krovati": [
    {
      "title": "Диваны со спальным местом",
      "links": [
        {
          "label": "Диван Мончелси с выкатной кроватью",
          "href": "/product/mnm-57-3"
        },
        {
          "label": "Малый диван-кровать Оливер",
          "href": "/product/ol-57-3"
        }
      ]
    },
    {
      "title": "Прикроватные тумбы",
      "links": [
        {
          "label": "Прикроватная тумба Кантри",
          "href": "/product/co-08-1"
        },
        {
          "label": "Прикроватная тумба Прованс",
          "href": "/product/pv-08-2"
        }
      ]
    }
  ],
  "/catalog/stoly": [
    {
      "title": "Стулья к столу",
      "links": [
        {
          "label": "Стул Мончелси",
          "href": "/product/mnm-23-1"
        },
        {
          "label": "Стул Оливер",
          "href": "/product/ol-23-1"
        }
      ]
    }
  ],
  "/kids/catalog": [
    {
      "title": "Столы для детской",
      "links": [
        {
          "label": "Письменный стол Принцесса Роза с двумя тумбами",
          "href": "/product/pr-66-6"
        },
        {
          "label": "Детский столик Принцесса Роза",
          "href": "/product/pr-81-1"
        }
      ]
    }
  ],
  "/kids/catalog/krovati": [
    {
      "title": "Для детской спальни",
      "links": [
        {
          "label": "Нижняя кровать для комплекса Оксфорд-1 без матраса",
          "href": "/product/ox-14-1"
        },
        {
          "label": "Прикроватная тумба Принцесса Роза",
          "href": "/product/pr-08-1"
        }
      ]
    }
  ]
}

export function RelatedModelLinks({ path }: { path: string }) {
  const groups = groupsByPath[path] ?? []
  if (!groups.length) return null
  return <aside aria-label="Другие подходящие модели" className="info-text" style={{ marginTop: "2rem", marginBottom: "2rem" }}>
    {groups.map(group => <section key={group.title}>
      <h2>{group.title}</h2>
      <ul className="nav-links">{group.links.map(link => <li key={link.href}>
        <Link href={link.href}>{link.label}</Link>
      </li>)}</ul>
    </section>)}
  </aside>
}
