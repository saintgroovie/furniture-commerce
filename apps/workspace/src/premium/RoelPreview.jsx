import React, { useEffect, useState } from "react";
import { watchCard } from "./roel-watch.mjs";
import { liveFetch } from "./storage.js";
import "./roel-preview.css";

const rub = n => (n / 100).toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
const hints = {
  unmatched: "Не подтверждена связь с документом 1С. Сверка сумм недоступна.",
  pending: "Ожидается первая фоновая сверка текущей версии счёта.",
  failed: "Сверка не удалась. Подтверждённых сумм пока нет. Сервер повторит попытку.",
  decision: "Сначала требуется решение директора или бухгалтера и проверка реквизитов бухгалтерией.",
  invoice: "Для сверки нужен зарегистрированный счёт по этому заказу.",
  offline: "Сверка с 1С отключена. Показаны только данные OS.",
  unverified: "Данные 1С не подтверждены. Проверьте привязку счёта и полноту ответа.",
  snapshot: "Показаны связанные поступления банка и кассы без возвратов и корректировок.",
};
const labels = { none: "Нет поступлений", partial: "Частичная оплата", paid: "Сумма счёта получена", excess: "Поступления выше суммы счёта" };
const day = value => value.split("-").reverse().join(".");
export function RoelPreview({ data, item, invoice }) {
  if (data.access?.role !== "god" || data.access.enabled === false) return null;
  if (invoice && (invoice.status !== "registered" || invoice.sourceType !== "order" ||
      !invoice.sourceId || (item && invoice.sourceId !== item.id))) return null;
  if (item && (item.operatingOrg !== "roel" || !item.sale?.active ||
      item.sale.mode === "local" || item.sale.changed || item.sale.blocked)) return null;
  if (!item && !invoice) return null;
  const p = new URLSearchParams({ id: invoice ? invoice.sourceId : item.id });
  if (item) {
    p.set("version", String(item.sale.version));
    p.set("hash", item.sale.sourceHash);
  }
  if (invoice) {
    p.set("invoice", invoice.id);
    p.set("revision", String(invoice.version));
  }
  const query = p.toString();
  const key = JSON.stringify([query, item?.sale.mode, item?.version, data.session?.id, data.access.id, data.access.actorId]);
  return <Panel key={key} query={query} />;
}
function Panel({ query }) {
  const [view, setView] = useState(null);
  useEffect(() => watchCard(signal => liveFetch("/api/live/roel?" + query, {
    signal, headers: { "x-woodright-view": "roel" },
  }), setView), [query]);
  const r = view?.state === "snapshot" ? view.report : null;
  const old = r && ["failed","stale"].includes(view.freshness);
  return <section className="wr-roel" aria-label="Сверка с 1С РОЭЛ">
    <div className="wr-roel-head">
      <div><strong>1С · РОЭЛ</strong><small>{view?.background ? "Фоновая сверка · только чтение" : "Только просмотр"}</small></div>
      {!view ? <span role="status">Сверяем…</span> : r && <div>
        <strong>{old ? "Последние подтверждённые данные" : labels[r.status]}</strong>
        <small>{view.source === "roel-live" ? "Рабочая 1С" : "Тестовая копия"} · сверено {new Date(view.checkedAt).toLocaleString("ru-RU")}</small>
      </div>}
    </div>
    <div aria-live="polite" aria-busy={!view}>
      {view?.error && <p role="alert">Сверка недоступна. Обновите карточку и проверьте привязку счёта.</p>}
      {view && !view.error && <>
        {old && <p role="status" className="wr-roel-alert">{view.freshness === "failed"
            ? "Последнее обновление не удалось." : "Данные старше 30 минут."} Суммы 1С могут быть устаревшими.</p>}
          <p>{hints[view.state]}</p>
        <dl>
          <div><dt>Продажа в OS</dt><dd>{rub(view.total)}</dd></div>
          <div><dt>Оплаты в OS</dt><dd>{rub(view.paid)}</dd></div>
          {r && <>
            <div><dt>Поступления в 1С</dt><dd>{rub(r.incoming)}</dd></div>
            <div><dt>{r.difference < 0 ? "Сверх счёта" : "Разница со счётом"}</dt><dd>{rub(Math.abs(r.difference))}</dd></div>
            <div><dt>Реализации в 1С</dt><dd>{rub(r.shipped)}</dd></div>
          </>}
        </dl>
        {r && <>
          <p>Банк {rub(r.bank)} · Касса {rub(r.cash)}</p>
          {!old && r.mismatch && <p className="wr-roel-alert">Поступления отличаются от оплат в OS. Проверьте распределение вручную.</p>}
          {r.status === "excess" && <p className="wr-roel-alert">Проверьте, какая часть поступлений относится к этому счёту.</p>}
          <strong>Проведённые реализации · {r.posted}</strong>
          {r.shipments.map((shipment,i) => <div key={i} className="wr-roel-row">
            <span>{day(shipment.date)}</span><span>{rub(shipment.sum)}</span>
          </div>)}
          {r.unposted > 0 && <small>Без проведения · {r.unposted}. В сумму не включены.</small>}
          <small>Разница рассчитана по связанным поступлениям без учёта зачётов. Она не подтверждает долг.</small>
        </>}
        {view.drafts.length > 0 && <>
          <strong>Предпросмотр по отгрузкам OS</strong>
          {view.drafts.map((d,i) => <details key={d.id}>
            <summary>Отгрузка {i+1} · {d.date.split("-").reverse().join(".")} · {rub(d.sum)}</summary>
            {d.items.map((l,j) => <p key={j}>{l.name} × {l.qty} · {rub(l.sum)}
              {!l.mapped && <small>Проверьте соответствие товара и единицы в 1С</small>}</p>)}
          </details>)}
          <small>Перед оформлением проверьте существующие реализации, склад, договор и НДС.</small>
        </>}
      </>}
    </div>
  </section>;
}

export function useRoelList(data, visible) {
  const [list,setList] = useState(null);
  const allow = visible && data.mode === "live" && data.access?.role === "god" && data.access.enabled !== false;
  const ids = allow ? (data.invoices || []).filter(i => i.status === "registered")
    .map(i => i.id + ":" + i.version).join(",") : "";
  const key = JSON.stringify([ids,data.session?.id,data.access?.actorId,data.access?.id]);
  useEffect(() => {
    if (!ids) { setList(null); return; }
    const items = ids.split(",");
    return watchCard(async signal => {
      const entries = new Map();
      for (let n=0;n<items.length;n+=20) {
        const batch = encodeURIComponent(items.slice(n,n+20).join(","));
        const answer = await liveFetch("/api/live/roel?batch="+batch,{ signal, headers:{"x-woodright-view":"roel"} });
        if (!answer.enabled) return { enabled:false };
        for (const row of answer.rows) entries.set(row.id,row);
      }
      return {enabled:true,entries};
    },value=>setList(value ? {key,...value} : null));
  },[ids,key]);
  return allow && list?.key === key ? list : null;
}
const short = { unmatched:"Нужна привязка", blocked:"Проверьте заказ", pending:"Ожидает сверки",
  failed:"Ошибка сверки", stale:"Данные устарели" };
export function RoelBadge({entry}) {
  if (!entry) return null;
  return <small>1С · {entry.state === "snapshot"
    ? "Оплата " + rub(entry.incoming) + " · Отгрузка " + rub(entry.shipped)
    : short[entry.state] || "Нет подтверждения"}</small>;
}
