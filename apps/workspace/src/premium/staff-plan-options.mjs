// Proposed capabilities are never consumed by role checks or account updates.
export const planOptions = [
  ["seller", "Продавец", [
    "Принимать товар в шоуруме.",
    "Принимать и оформлять заказы покупателей в выбранных организациях.",
    "Отмечать полученные наличные — частичную предоплату, доплату или полную оплату.",
    "Применять скидку в процентах или рублях к отдельным позициям и ко всему черновику счёта самостоятельно, без согласования с директором.",
  ]],
  ["logistics", "Логист", [
    "Передавать задания в производство, контролировать этапы и руководить отгрузкой.",
    "Видеть техническое задание из другой компании без доступа к её продажам.",
  ]],
  ["production", "Производство", [
    "Работать только с назначенными заданиями Кластера без управления цехом.",
  ]],
  ["director", "Директор", ["Работать в своей организации без управления правами сотрудников."]],
  ["accountant", "Бухгалтер", ["Работать в пределах своей организации."]],
];

export function availablePlanCompanies(role, employer) {
  if (role === "seller") return ["roel", "cluster"];
  if (!planOptions.some(([value]) => value === role)) return [];
  if (role === "logistics" || role === "production")
    return employer === "cluster" ? ["cluster"] : [];
  return ["roel", "cluster"].includes(employer) ? [employer] : [];
}
