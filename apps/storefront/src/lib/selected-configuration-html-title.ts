// Finite owner-approved title matrix. H1, OG and product data keep their original source.
const titlesBySku: Readonly<Record<string, string>> = {
  "AL-14-1": "Кровать Вилли Винки, роспись «Albion», 90×190 см | Woodright",
  "AL-15-1": "Кровать Вилли Винки, роспись «Albion», 120×190 см | Woodright",
  "CO-14-2": "Кровать Кантри с подъёмным механизмом, 90×190 см | Woodright",
  "CO-15-2": "Кровать Кантри с подъёмным механизмом, 120×190 см | Woodright",
  "CO-65-1": "Письменный стол Кантри, тумба с полками справа | Woodright",
  "CO-65-2": "Письменный стол Кантри, тумба с полками слева | Woodright",
  "MNM-14-2": "Кровать Мончелси без изножья, 90×190 см | Woodright",
  "MNM-16-2": "Кровать Мончелси без изножья, 140×190 см | Woodright",
  "OL-14-1": "Кровать Оливер, 90×190 см | Woodright",
  "OL-15-1": "Кровать Оливер, 120×190 см | Woodright",
  "OL-16-1": "Кровать Оливер, 140×190 см | Woodright",
  "OL-17-1": "Кровать Оливер, 160×200 см | Woodright",
  "OL-18-1": "Кровать Оливер, 180×200 см | Woodright",
  "OL-14-2": "Кровать Оливер без изножья, 90×190 см | Woodright",
  "OL-15-2": "Кровать Оливер без изножья, 120×190 см | Woodright",
  "OL-16-2": "Кровать Оливер без изножья, 140×190 см | Woodright",
  "OL-17-2": "Кровать Оливер без изножья, 160×200 см | Woodright",
  "OL-18-2": "Кровать Оливер без изножья, 180×200 см | Woodright",
  "PR-14-1": "Кровать Принцесса Роза с рисунком, без изножья, 90×190 см | Woodright",
  "PR-15-1": "Кровать Принцесса Роза с рисунком, без изножья, 120×190 см | Woodright",
  "PR-65-5": "Письменный стол Принцесса Роза, тумба с полками справа | Woodright",
  "PR-65-6": "Письменный стол Принцесса Роза, тумба с полками слева | Woodright",
  "PR-65-7": "Письменный стол Принцесса Роза, тумба с ящиками справа | Woodright",
  "PR-65-8": "Письменный стол Принцесса Роза, тумба с ящиками слева | Woodright",
  "PR-66-6": "Письменный стол Принцесса Роза с двумя тумбами, полки слева, ящики справа | Woodright",
  "PR-66-7": "Письменный стол Принцесса Роза с двумя тумбами, ящики слева, полки справа | Woodright",
  "PV-14-1": "Кровать Прованс без изножья, 90×190 см | Woodright",
  "PV-15-1": "Кровать Прованс без изножья, 120×190 см | Woodright",
  "PV-16-1": "Кровать Прованс без изножья, 140×190 см | Woodright",
  "PV-17-1": "Кровать Прованс без изножья, 160×200 см | Woodright",
  "PV-18-1": "Кровать Прованс без изножья, 180×200 см | Woodright",
  "PV-15-2": "Кровать Прованс с тканью без изножья, 120×190 см | Woodright",
  "PV-16-2": "Кровать Прованс с тканью без изножья, 140×190 см | Woodright",
  "PV-65-5": "Письменный стол Прованс, тумба с полками справа | Woodright",
  "PV-65-6": "Письменный стол Прованс, тумба с полками слева | Woodright",
  "PV-65-7": "Письменный стол Прованс, тумба с ящиками справа | Woodright",
  "PV-65-8": "Письменный стол Прованс, тумба с ящиками слева | Woodright",
  "PV-66-6": "Письменный стол Прованс с двумя тумбами, полки слева, ящики справа | Woodright",
  "PV-66-7": "Письменный стол Прованс с двумя тумбами, ящики слева, полки справа | Woodright"
}

const supportedHandles = new Set(["al-14-1", "al-15-1", "co-14-2", "co-15-2", "co-65-1", "co-65-2", "mnm-14-2", "mnm-16-2", "ol-14-1", "ol-15-1", "ol-16-1", "ol-17-1", "ol-18-1", "ol-14-2", "ol-15-2", "ol-16-2", "ol-17-2", "ol-18-2", "pr-14-1", "pr-15-1", "pr-65-5", "pr-65-6", "pr-65-7", "pr-65-8", "pr-66-6", "pr-66-7", "pv-14-1", "pv-15-1", "pv-16-1", "pv-17-1", "pv-18-1", "pv-15-2", "pv-16-2", "pv-65-5", "pv-65-6", "pv-65-7", "pv-65-8", "pv-66-6", "pv-66-7"])

/** Only a variant actually selected by the PDP may name this HTML document. */
export function selectedConfigurationHtmlTitle(handle: string, selectedSku: unknown): string | null {
  if (!supportedHandles.has(handle) || typeof selectedSku !== "string") return null
  // Two literal aliases observed in the retained Albion public snapshots only.
  const confirmedSku = handle === "al-14-1" && selectedSku === "al-14-1" ? "AL-14-1"
    : handle === "al-15-1" && selectedSku === "al-15-1" ? "AL-15-1" : selectedSku
  return Object.prototype.hasOwnProperty.call(titlesBySku, confirmedSku) ? titlesBySku[confirmedSku]! : null
}
