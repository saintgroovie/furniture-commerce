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
    },
    {
      "title": "Навесные полки Мончелси",
      "links": [
        {
          "label": "Навесная полка Мончелси (модуль)",
          "href": "/product/mnm-69-1"
        },
        {
          "label": "Навесная полка Мончелси с дверкой (модуль)",
          "href": "/product/mnm-69-2"
        }
      ]
    },
    {
      "title": "Стеллажи и этажерки Оливер",
      "links": [
        {
          "label": "Широкий стеллаж Оливер",
          "href": "/product/ol-62-2"
        },
        {
          "label": "Малая этажерка Оливер, 3 полки",
          "href": "/product/ol-68-1"
        },
        {
          "label": "Большая этажерка Оливер, 6 полок",
          "href": "/product/ol-68-2"
        }
      ]
    },
    {
      "title": "Этажерки Прованс",
      "links": [
        {
          "label": "Малая этажерка Прованс, 3 полки",
          "href": "/product/pv-68-1"
        },
        {
          "label": "Большая этажерка Прованс, 6 полок",
          "href": "/product/pv-68-2"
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
    },
    {
      "title": "Консоли с ящиками",
      "links": [
        {
          "label": "Консоль Оливер",
          "href": "/product/ol-44-1"
        },
        {
          "label": "Консоль Оливер с полками",
          "href": "/product/ol-44-2"
        }
      ]
    },
    {
      "title": "Малые банкетки к консоли",
      "links": [
        {
          "label": "Малая банкетка Мончелси",
          "href": "/product/mnm-55-1"
        },
        {
          "label": "Малая банкетка Оливер",
          "href": "/product/ol-55-1"
        },
        {
          "label": "Малая банкетка Прованс",
          "href": "/product/pv-55-1"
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
    },
    {
      "title": "Банкетки для изножья кровати",
      "links": [
        {
          "label": "Большая банкетка Оливер",
          "href": "/product/ol-55-2"
        },
        {
          "label": "Большая банкетка Прованс",
          "href": "/product/pv-55-2"
        }
      ]
    },
    {
      "title": "Напольные зеркала для спальни",
      "links": [
        {
          "label": "Напольное зеркало Мончелси",
          "href": "/product/mnm-09-2"
        },
        {
          "label": "Напольное зеркало Оливер",
          "href": "/product/ol-09-2"
        },
        {
          "label": "Напольное зеркало Прованс",
          "href": "/product/pv-09-2"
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
        },
        {
          "label": "Стул Прованс",
          "href": "/product/pv-23-1"
        }
      ]
    },
    {
      "title": "Книжные полки для рабочего места",
      "links": [
        {
          "label": "Малая книжная полка Кантри",
          "href": "/product/co-69-1"
        },
        {
          "label": "Одноярусная книжная полка Оливер",
          "href": "/product/ol-69-1"
        },
        {
          "label": "Двухъярусная книжная полка Оливер",
          "href": "/product/ol-69-2"
        },
        {
          "label": "Трёхъярусная книжная полка Оливер",
          "href": "/product/ol-69-3"
        },
        {
          "label": "Угловая книжная полка Оливер",
          "href": "/product/ol-69-4"
        },
        {
          "label": "Книжная полка Прованс",
          "href": "/product/pv-69-1"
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
    },
    {
      "title": "Стулья для детской",
      "links": [
        {
          "label": "Стул Принцесса Роза",
          "href": "/product/pr-23-1"
        },
        {
          "label": "Детский стульчик Принцесса Роза с рисунком",
          "href": "/product/pr-82-1"
        }
      ]
    },
    {
      "title": "Стеллажи и этажерки для книг",
      "links": [
        {
          "label": "Стеллаж для книг Принцесса Роза",
          "href": "/product/pr-62-1"
        },
        {
          "label": "Малая этажерка Принцесса Роза, 3 полки",
          "href": "/product/pr-68-1"
        },
        {
          "label": "Большая этажерка Принцесса Роза, 6 полок",
          "href": "/product/pr-68-2"
        }
      ]
    },
    {
      "title": "Туалетный столик и зеркала",
      "links": [
        {
          "label": "Туалетный столик Принцесса Роза",
          "href": "/product/pr-06-1"
        },
        {
          "label": "Навесное зеркало Принцесса Роза",
          "href": "/product/pr-09-1"
        },
        {
          "label": "Напольное зеркало Принцесса Роза",
          "href": "/product/pr-09-2"
        }
      ]
    },
    {
      "title": "Для книг и техники",
      "links": [
        {
          "label": "Книжная полка Принцесса Роза",
          "href": "/product/pr-69-1"
        },
        {
          "label": "Тумба для телевизора Принцесса Роза",
          "href": "/product/pr-42-1"
        }
      ]
    },
    {
      "title": "Для ухода за малышом",
      "links": [
        {
          "label": "Съёмная пеленальная столешница Принцесса Роза с рисунком",
          "href": "/product/pr-83-1"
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
        },
        {
          "label": "Настенные часы Принцесса Роза",
          "href": "/product/pr-30-1"
        }
      ]
    },
    {
      "title": "Комплекс Оксфорд-1 и дополнения",
      "links": [
        {
          "label": "Комплекс Оксфорд-1 с выдвижной столешницей без нижней кровати",
          "href": "/product/ox-90-1"
        },
        {
          "label": "Нижняя кровать Оксфорд 120 × 185 см без матраса",
          "href": "/product/ox-14-11"
        },
        {
          "label": "Ступени с перилами и ящиками Оксфорд",
          "href": "/product/s-ox-05"
        }
      ]
    },
    {
      "title": "Бортики для кровати Принцесса Роза",
      "links": [
        {
          "label": "Малый бортик Принцесса Роза, 70 см",
          "href": "/product/pr-84-1"
        },
        {
          "label": "Большой бортик Принцесса Роза, 100 см",
          "href": "/product/pr-84-2"
        }
      ]
    },
    {
      "title": "Банкетки для детской спальни",
      "links": [
        {
          "label": "Малая банкетка Принцесса Роза",
          "href": "/product/pr-55-1"
        },
        {
          "label": "Большая банкетка Принцесса Роза",
          "href": "/product/pr-55-2"
        },
        {
          "label": "Малая банкетка Вилли Винки",
          "href": "/product/te-55-1"
        }
      ]
    }
  ],
  "/catalog": [
    {
      "title": "Мягкая мебель Оливер",
      "links": [
        {
          "label": "Кресло Оливер",
          "href": "/product/ol-56-1"
        },
        {
          "label": "Малый диван Оливер",
          "href": "/product/ol-57-1"
        },
        {
          "label": "Большой диван Оливер",
          "href": "/product/ol-57-2"
        }
      ]
    },
    {
      "title": "Хранение и декор для гостиной",
      "links": [
        {
          "label": "Сундук Оливер",
          "href": "/product/ol-07-1"
        },
        {
          "label": "Тумба для телевизора Прованс",
          "href": "/product/pv-42-2"
        },
        {
          "label": "Настенные часы Оливер",
          "href": "/product/ol-30-1"
        }
      ]
    }
  ]
}

export function RelatedModelLinks({ path }: { path: string }) {
  const groups = groupsByPath[path] ?? []
  if (!groups.length) return null
  const catalogue = path === "/catalog" || path === "/kids/catalog"
  return <aside
    aria-label="Другие подходящие модели"
    className={catalogue ? "related-model-links related-model-links--catalog" : "related-model-links"}
  >
    {catalogue && (
      <p className="catalog-picks-label">
        Подборки моделей<span className="catalog-picks-note"> · Фильтры к ним не применяются</span>
      </p>
    )}
    {groups.map(group => <section key={group.title}>
      <h2>{group.title}</h2>
      <ul role="list">{group.links.map(link => <li key={link.href}>
        <Link href={link.href}>{link.label}</Link>
      </li>)}</ul>
    </section>)}
  </aside>
}
