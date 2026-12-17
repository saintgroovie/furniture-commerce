import { requestTime } from "./model.mjs";
import React, { useState } from "react";
import { Badge, Button, FormError, Notice, Section } from "./ui.jsx";
import { useDeskCommand } from "./DeskTools.jsx";

const money = (value) => new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" }).format(Number(value));
function Snapshot({ snapshot, financial, renderLines }) {
  return <div className="form-stack">
    {snapshot.notes && <p className="preserve-lines">{snapshot.notes}</p>}
    {renderLines(snapshot)}
    {financial && <p><strong>Сумма по редакции: {money(snapshot.lines.reduce((sum, line) => sum + Math.round(Number(line.price) * 100) * line.qty, 0) / 100)}</strong></p>}
  </div>;
}

// Parent keys this component by saved head version: approval never survives a refreshed proposal.
export function OrderRevisions({ item, data, openPanel, refresh, notify, renderLines }) {
  const state = item.revision;
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const send = useDeskCommand();
  const financial = data.access?.financial === true;
  const canWrite = data.capabilities.orderRevisions && state?.installed;
  if (!state?.installed) return null;
  async function act(type) {
    setBusy(true); setError("");
    try {
      await send({ type, orderId: item.id, expectedVersion: state.version,
        revisionId: state.pending.id,
        ...(type === "order.revision.approve" ? {
          revisionHash: state.pending.hash, confirm: confirmed, clientAgreementConfirmed: confirmed,
        } : {}),
      });
      setConfirmed(false);
      await refresh();
      notify(type === "order.revision.approve" ? "Редакция подтверждена. Исходный заказ и счета сохранены." : "Предложение отозвано; прежняя согласованная версия сохранена.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <>
    {state.approved && <Section title={`Согласованная редакция №${state.approved.number}`}>
      <Badge tone="positive">Подтверждена</Badge>
      {financial && <p className="muted small">Подтвердил: {data.staff.find((person) => person.id === state.approved.approvedBy)?.name || "Сотрудник"}
        {state.approved.approvedAt ? ` · ${requestTime(state.approved.approvedAt)}` : ""}</p>}
      {financial && <Notice>Отдельная согласованная редакция. Исходные суммы Medusa, выставленные счета, оплата и остатки автоматически не меняются.</Notice>}
      <Snapshot snapshot={state.approved} financial={financial} renderLines={renderLines} />
    </Section>}
    {state.pendingChange && <Notice>
      Есть предложение изменений, которое ещё не подтверждено.
      {state.approved ? " Для работы используется показанная согласованная редакция." : " Ниже показан исходный сохранённый состав."}
    </Notice>}
    {state.pending && financial && <Section title={`Предложение редакции №${state.pending.number}`}>
      <Badge tone="waiting">Не подтверждено</Badge>
      <p className="preserve-lines">Причина: {state.pending.reason}</p>
      <Snapshot snapshot={state.pending} financial renderLines={renderLines} />
      {state.manualHold && <Notice>{state.manualHold}</Notice>}
      {canWrite && <div className="form-stack">
        <label><input type="checkbox" disabled={busy || Boolean(state.manualHold)} checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)} />{" "}
          Все условия этой редакции и цена согласованы с клиентом
        </label>
        <Button disabled={busy || !confirmed || Boolean(state.manualHold)} onClick={() => act("order.revision.approve")}>
          Подтвердить редакцию №{state.pending.number}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => act("order.revision.discard")}>Отозвать предложение</Button>
      </div>}
    </Section>}
    {canWrite && <Section title="Изменить согласованные условия">
      {state.manualHold && !state.pending && <Notice>{state.manualHold} Предложение можно сохранить для ручного согласования.</Notice>}
      <Button variant="secondary" disabled={busy} onClick={() => openPanel({ type: "orderRevision", id: item.id })}>
        {state.pending ? "Подготовить новую редакцию предложения" : "Предложить редакцию"}
      </Button>
    </Section>}
    <FormError>{error}</FormError>
  </>;
}
