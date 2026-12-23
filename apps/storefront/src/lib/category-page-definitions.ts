export const CATEGORY_PAGES = [
  {
    "h1": "Кровати Woodright",
    "title": "Кровати для спальни и модели с подъёмным механизмом | Woodright",
    "description": "Подберите кровать Woodright для спальни. Сравните размеры спального места и каркаса, высоту изголовья и комплектацию моделей с подъёмным механизмом.",
    "intro": "Матрас подбирайте по размеру спального места, а место в комнате рассчитывайте по внешним габаритам кровати. У модели с подъёмным механизмом уточните, какое основание входит в комплект.",
    "main_cta": "Выбрать модель",
    "secondary_cta": "Помочь с выбором",
    "internal_links": [
      "/catalog",
      "/about/materials",
      "/delivery",
      "/contacts"
    ],
    "path": "/catalog/krovati",
    "scope": "main",
    "slug": "krovati"
  },
  {
    "h1": "Шкафы Woodright",
    "title": "Шкафы для одежды, шкафы-витрины и буфеты | Woodright",
    "description": "Сравните двухдверные шкафы для одежды, витрины и буфеты Woodright. Выберите модель по ширине, глубине и внутреннему устройству.",
    "intro": "В шкафу для одежды проверьте глубину отделения для вешалок и место для открывания дверей. Для посуды сравните витрину и буфет по высоте полок и размеру закрытых отделений.",
    "main_cta": "Выбрать модель",
    "secondary_cta": "Помочь с выбором",
    "internal_links": [
      "/catalog",
      "/about/materials",
      "/delivery",
      "/contacts"
    ],
    "path": "/catalog/shkafy",
    "scope": "main",
    "slug": "shkafy"
  },
  {
    "h1": "Комоды Woodright",
    "title": "Высокие и широкие комоды с ящиками | Woodright",
    "description": "Сравните высокие и широкие комоды Woodright для спальни и столовой. Посмотрите размеры моделей, расположение ящиков и варианты отделки.",
    "intro": "Если вдоль стены мало места, присмотритесь к высокому комоду. Под зеркалом удобно разместить широкий комод. Оставьте место для открытых ящиков, а при выборе деревянной модели уточните материал корпуса и фасадов.",
    "main_cta": "Выбрать модель",
    "secondary_cta": "Помочь с выбором",
    "internal_links": [
      "/catalog",
      "/about/materials",
      "/delivery",
      "/contacts"
    ],
    "path": "/catalog/komody",
    "scope": "main",
    "slug": "komody"
  },
  {
    "h1": "Столы Woodright",
    "title": "Письменные и обеденные столы, туалетные столики | Woodright",
    "description": "Выберите письменный стол с одной или двумя тумбами, раздвижной обеденный стол или туалетный столик с зеркалом. Сравните размеры моделей Woodright.",
    "intro": "Для кабинета сравните письменные столы с одной и двумя тумбами. Для столовой измерьте, сколько места займёт раздвижной стол в раскрытом виде. Если выбираете стол из массива, уточните материал столешницы и основания.",
    "main_cta": "Выбрать модель",
    "secondary_cta": "Помочь с выбором",
    "internal_links": [
      "/catalog",
      "/about/materials",
      "/delivery",
      "/contacts"
    ],
    "path": "/catalog/stoly",
    "scope": "main",
    "slug": "stoly"
  },
  {
    "h1": "Детские кровати Woodright",
    "title": "Детские кровати с ящиками и кроватки для малышей | Woodright",
    "description": "Выберите кроватку для новорождённого, детскую кровать с ящиками или модель-трансформер. Сравните размеры и комплектацию детских кроватей Woodright.",
    "intro": "Сравните детские кровати по размеру спального места и длине каркаса. Для модели с ящиками оставьте сбоку место, чтобы их выдвинуть. Уточните, входят ли бортики и ящики в выбранную комплектацию.",
    "main_cta": "Выбрать модель",
    "secondary_cta": "Помочь с выбором",
    "internal_links": [
      "/catalog",
      "/about/materials",
      "/delivery",
      "/contacts"
    ],
    "path": "/kids/catalog/krovati",
    "scope": "kids",
    "slug": "krovati"
  }
] as const

/** Synchronous category routing; no catalog fetch or streamed notFound response. */
export function isMissingCategoryRoute(pathname: string): boolean {
  const segments = pathname.split("/")
  const decode = (value: string | undefined): string | null => {
    if (value == null) return null
    try { return decodeURIComponent(value) } catch { return null }
  }
  const first = decode(segments[1])
  const scope = first === "catalog" ? "main"
    : first === "kids" && decode(segments[2]) === "catalog" ? "kids" : null
  if (scope == null || segments[0] !== "") return false
  const slugIndex = scope === "main" ? 2 : 3
  // Parent catalog routes, including their single trailing slash, stay intact.
  if (segments.length === slugIndex ||
      (segments.length === slugIndex + 1 && segments[slugIndex] === "")) return false
  const singleSlug = segments.length === slugIndex + 1 ||
    (segments.length === slugIndex + 2 && segments[slugIndex + 1] === "")
  if (!singleSlug) return true
  const slug = decode(segments[slugIndex])
  return !CATEGORY_PAGES.some(page => page.scope === scope && page.slug === slug)
}
