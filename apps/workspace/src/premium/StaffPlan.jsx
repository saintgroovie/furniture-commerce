import React, { useEffect, useRef, useState } from "react";
import { Button, Field, Notice, Section } from "./ui.jsx";
import { liveFetch } from "./storage.js";
import { STAFF_ORGANIZATIONS } from "./staff-directory-model.mjs";
import { planOptions, availablePlanCompanies } from "./staff-plan-options.mjs";

const endpoint = "/api/live/staff-plan";

export function StaffPlan({ row, writable, onDirty }) {
  const [saved, setSaved] = useState(null);
  const [role, setRole] = useState("");
  const [organizations, setOrganizations] = useState([]);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const attempt = useRef(null);
  const allowed = availablePlanCompanies(role, row.organization);
  const dirty = !!saved && (role !== (saved.plan?.role || "") ||
    JSON.stringify(organizations) !== JSON.stringify(saved.plan?.organizations || []));
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  useEffect(() => {
    const controller = new AbortController();
    setSaved(null);
    setError("");
    liveFetch(endpoint + "?id=" + encodeURIComponent(row.id), { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        if (data.profileVersion !== row.version)
          throw Error("Профиль изменён. Обновите справочник и откройте карточку заново.");
        setRole(data.plan?.role || "");
        setOrganizations(data.plan?.organizations || []);
        setSaved(data);
        attempt.current = null;
      })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [row.id, row.version, reload]);

  async function save(clear) {
    if (busy || !writable || !saved) return;
    if (clear && !window.confirm("Очистить только запланированные права? Действующий доступ сохранится.")) return;
    const body = {
      id: row.id, intent: clear ? "plan.clear" : "plan.save", profileVersion: row.version,
      expectedVersion: saved.version, plan: clear ? null : { role, organizations },
    };
    const fingerprint = JSON.stringify(body);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await liveFetch(endpoint, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, key: attempt.current.key }),
      });
      setNotice(clear ? "План очищен. Доступ не изменён." : "План сохранён. Доступ не изменён.");
      setSaved(null);
      setReload(n => n + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Section title="Запланированные права">
      <p className="muted">План сохраняется в профиле. Вход не выдаётся. Ранее созданные приглашения действуют отдельно и могут предусматривать другую роль.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!saved && !error && <p role="status">Загружаем план…</p>}
      {error && <Button variant="secondary" disabled={busy} onClick={() => {
        if (!dirty || window.confirm("Загрузить сохранённый план без ваших правок?")) {
          setNotice("");
          setReload(n => n + 1);
        }
      }}>Перечитать план</Button>}
      {saved && (
        <div className="form-stack">
          {saved.stale && (
            <Notice>
              Прежний план требует проверки. Профиль изменён.
              <p>Прежняя роль — {planOptions.find(([value]) => value === saved.previousPlan.role)?.[1]}.</p>
              <p>Организации — {saved.previousPlan.organizations.map(id => STAFF_ORGANIZATIONS[id]).join(", ")}.</p>
              <ul>{planOptions.find(([value]) => value === saved.previousPlan.role)?.[2].map(line => <li key={line}>{line}</li>)}</ul>
              Выберите роль и организации заново или очистите прежний план. Доступ не изменён.
            </Notice>
          )}
          <Field label="Будущая роль">
            <select disabled={!writable || busy} value={role} onChange={e => {
              setRole(e.target.value);
              setOrganizations([]);
              setNotice("");
            }}>
              <option value="" disabled>Выберите роль</option>
              {planOptions.map(([value, label]) =>
                <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          {role && !allowed.length && <Notice>
            {["production", "logistics"].includes(role)
              ? "Для этой роли нужна организация Кластер в профиле."
              : "Сначала укажите организацию в профиле."}
          </Notice>}
          {!!allowed.length && (
            <div role="group" aria-label="Организации плана">
              {allowed.map(id => (
                <label key={id} className="staff-check">
                  <input type={role === "seller" ? "checkbox" : "radio"} name="plan-company"
                    disabled={!writable || busy} checked={organizations.includes(id)}
                    onChange={e => {
                      setNotice("");
                      setOrganizations(allowed.filter(c => c === id ? e.target.checked : organizations.includes(c)));
                    }} />
                  {STAFF_ORGANIZATIONS[id]}
                </label>
              ))}
            </div>
          )}
          {role && <>
            <ul className="staff-permissions">
              {planOptions.find(([value]) => value === role)?.[2].map(line => <li key={line}>{line}</li>)}
            </ul>
            {["seller", "logistics"].includes(role) && (
              <Notice>Действующие роли OS пока не поддерживают этот набор действий. Перенос в действующий доступ отключён.</Notice>
            )}
          </>}
          {writable && <>
            <Button disabled={busy || !dirty || !role || !organizations.length ||
              organizations.some(id => !allowed.includes(id))} onClick={() => save(false)}>
              Сохранить план
            </Button>
            {(saved.plan || saved.stale) && <Button variant="secondary" disabled={busy}
              onClick={() => save(true)}>Очистить план</Button>}
          </>}
        </div>
      )}
    </Section>
  );
}
