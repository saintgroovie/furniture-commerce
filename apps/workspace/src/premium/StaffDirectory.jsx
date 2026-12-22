import { StaffPlan } from "./StaffPlan.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  UserCircle,
  MagnifyingGlass,
  Plus,
  EnvelopeSimple,
  PencilSimple,
  LockKey,
  Buildings,
} from "@phosphor-icons/react";
import {
  Button,
  Field,
  FormError,
  Notice,
  Section,
  PageHeading,
  Empty,
  Drawer,
  Badge,
} from "./ui.jsx";
import { ROLE_LABELS } from "./RoleHome.jsx";
import { roleHelp } from "./role-help.mjs";
import { liveFetch } from "./storage.js";
import {
  STAFF_ORGANIZATIONS,
  directoryRows,
  staffAccessStatus,
  filterDirectory,
  staffDirectoryPermissions,
  staffMailto,
} from "./staff-directory-model.mjs";

export function ProfileForm({ row, accounts, rows, onSaved, onDirty }) {
  const initial = useMemo(
    () => ({
      name: row.name || "",
      email: row.email || "",
      emailVerified: row.email_verified === true,
      additionalEmailsText: (row.additional_emails || []).join("\n"),
      organization: row.organization || "",
      position: row.position || "",
      status: row.status || "active",
      userId: row.userId || "",
    }),
    [row],
  );
  const [form, setForm] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const attempt = useRef(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const taken = new Set(
    rows
      .filter((r) => r.kind === "profile" && r.id !== row.id)
      .map((r) => r.userId)
      .filter(Boolean),
  );
  function field(key, value) {
    setForm((f) => ({
      ...f,
      [key]: value,
      ...(key === "email" ? { emailVerified: false } : {}),
    }));
  }
  return (
    <form
      className="form-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const body = {
          intent: row.kind === "profile" ? "profile.update" : "profile.create",
          ...(row.kind === "profile" ? { id: row.id } : {}),
          expectedVersion: row.version || 0,
          profile: {
            ...Object.fromEntries(
              Object.entries(form).filter(
                ([k]) => k !== "additionalEmailsText",
              ),
            ),
            additionalEmails: form.additionalEmailsText
              .split(/[\n,;]+/)
              .map((x) => x.trim())
              .filter(Boolean),
          },
        };
        const fingerprint = JSON.stringify(body);
        if (attempt.current?.fingerprint !== fingerprint)
          attempt.current = { fingerprint, key: crypto.randomUUID() };
        try {
          await liveFetch("/api/live/staff-directory", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, key: attempt.current.key }),
          });
          await onSaved();
        } catch (e) {
          setError(e.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Имя и фамилия">
        <input
          required
          maxLength={200}
          value={form.name}
          disabled={busy}
          onChange={(e) => field("name", e.target.value)}
          autoComplete="off"
        />
      </Field>
      <div className="staff-form-pair">
        <Field label="Организация">
          <select
            value={form.organization}
            disabled={busy}
            onChange={(e) => field("organization", e.target.value)}
          >
            <option value="">Без организации</option>
            {Object.entries(STAFF_ORGANIZATIONS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Должность">
          <input
            required
            maxLength={200}
            value={form.position}
            disabled={busy}
            onChange={(e) => field("position", e.target.value)}
          />
        </Field>
      </div>
      <Field
        label="Контактная почта"
        hint="Адрес в профиле. Его изменение не меняет почту для входа."
      >
        <input
          type="email"
          maxLength={254}
          value={form.email}
          disabled={busy}
          onChange={(e) => field("email", e.target.value)}
        />
      </Field>
      <label className="staff-check">
        <input
          type="checkbox"
          checked={form.emailVerified}
          disabled={busy || !form.email.trim()}
          onChange={(e) => field("emailVerified", e.target.checked)}
        />{" "}
        Адрес подтверждён сотрудником или владельцем
      </label>
      <Field
        label="Дополнительные почты"
        hint="По одному адресу на строку. Сохраняются в том же профиле и не создают новые входы."
      >
        <textarea
          rows={3}
          maxLength={2040}
          disabled={busy}
          value={form.additionalEmailsText}
          onChange={(e) => field("additionalEmailsText", e.target.value)}
        />
      </Field>
      <Field label="Состояние профиля">
        <select
          value={form.status}
          disabled={busy}
          onChange={(e) => field("status", e.target.value)}
        >
          <option value="active">Сотрудник работает</option>
          <option value="archived">Профиль в архиве</option>
        </select>
      </Field>
      <Field
        label="Связанный вход в OS"
        hint="Связь выбирается явно. Совпадение почты не выдаёт доступ."
      >
        <select
          value={form.userId}
          disabled={busy}
          onChange={(e) => field("userId", e.target.value)}
        >
          <option value="">Без входа в OS</option>
          {form.userId && !accounts.some((a) => a.id === form.userId) && (
            <option value={form.userId}>Текущий вход не загружен</option>
          )}
          {accounts
            .filter((a) => !taken.has(a.id) || a.id === form.userId)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.email}
              </option>
            ))}
        </select>
      </Field>
      {initial.userId && form.userId !== initial.userId && (
        <Notice>
          Изменение связи не закрывает прежний вход. Управляйте его доступом
          отдельно в карточке входа.
        </Notice>
      )}
      {form.status === "archived" && form.userId && (
        <Notice>
          Перед архивацией сначала закройте доступ на вкладке «Права и доступ».
        </Notice>
      )}
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy}>
        {busy
          ? "Сохраняем…"
          : row.kind === "profile"
            ? "Сохранить профиль"
            : "Создать профиль"}
      </Button>
    </form>
  );
}

export function ContactDetails({ row }) {
  const status = staffAccessStatus(row);
  return (
    <div className="staff-contact-details">
      <dl>
        <div>
          <dt>Организация</dt>
          <dd>{STAFF_ORGANIZATIONS[row.organization] || "Без организации"}</dd>
        </div>
        <div>
          <dt>Должность</dt>
          <dd>{row.position || "Не указана"}</dd>
        </div>
        <div>
          <dt>Контактная почта</dt>
          <dd>
            {row.email ? (
              <a href={staffMailto(row.email)}>{row.email}</a>
            ) : (
              "Не указана"
            )}
            {row.email && (
              <small>
                {row.email_verified
                  ? "Адрес подтверждён"
                  : "Адрес нужно подтвердить"}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>Почта для входа</dt>
          <dd>{row.loginEmail || "Вход не выдан"}</dd>
        </div>
        {row.additional_emails?.length > 0 && (
          <div>
            <dt>Дополнительные почты</dt>
            <dd>
              {row.additional_emails.map((e) => (
                <div key={e}>
                  <a href={staffMailto(e)}>{e}</a>
                </div>
              ))}
              <small>
                Адреса из контактов; подтверждение актуальности отдельно.
              </small>
            </dd>
          </div>
        )}
        <div>
          <dt>Роль в OS</dt>
          <dd>{ROLE_LABELS[row.access?.role] || "Не назначена"}</dd>
        </div>
        <div>
          <dt>Доступ</dt>
          <dd>{status.label}</dd>
        </div>
      </dl>
      {row.access?.expiresAt &&
        Number.isFinite(Date.parse(row.access.expiresAt)) && (
          <p className="muted">
            Доступ до{" "}
            {new Date(row.access.expiresAt).toLocaleString("ru-RU", {
              timeZone: "Europe/Moscow",
            })}{" "}
            (Москва)
          </p>
        )}
    </div>
  );
}

export function StaffDirectory({
  data,
  refresh,
  notify,
  accessForm,
  children,
}) {
  const [profiles, setProfiles] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [directoryWritable, setDirectoryWritable] = useState(false);
  const [query, setQuery] = useState(""),
    [organization, setOrganization] = useState("all"),
    [status, setStatus] = useState("all");
  const [opened, setOpened] = useState(null),
    [tab, setTab] = useState("profile"),
    [planning, setPlanning] = useState(false),
    [editing, setEditing] = useState(false),
    [dirty, setDirty] = useState(false);
  const { editProfiles: canEdit, manageAccess } = staffDirectoryPermissions(
    data.access,
    directoryWritable,
  );
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    liveFetch("/api/live/staff-directory", { signal: controller.signal })
      .then((r) => {
        if (!Array.isArray(r.profiles) || r.truncated)
          throw new Error("Справочник загружен не полностью. Обновите список");
        setProfiles(r.profiles);
        setDirectoryWritable(r.canEdit === true);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setProfiles([]);
          setDirectoryWritable(false);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);
  const rows = useMemo(
    () => directoryRows(profiles, data.staff || []),
    [profiles, data.staff],
  );
  const visible = filterDirectory(rows, { query, organization, status });
  const selected = rows.find((r) => r.id === opened);
  // Keep the new-profile form stable across ordinary input and filter renders.
  const newProfile = useMemo(
    () => ({
      kind: "new",
      version: 0,
      organization: Object.hasOwn(STAFF_ORGANIZATIONS, organization)
        ? organization
        : "",
    }),
    [organization],
  );
  const current = opened === "new" ? newProfile : selected;
  async function saved(message) {
    setOpened(null);
    setDirty(false);
    setRevision((n) => n + 1);
    await refresh();
    notify(message);
  }
  function open(row) {
    setOpened(row.id);
    setPlanning(!row.userId);
    setTab("profile");
    setEditing(false);
    setDirty(false);
  }
  const canPlan = manageAccess && !error && current?.kind === "profile" &&
    current.status === "active" && opened !== "new";
  function switchEditor() {
    if (dirty && !window.confirm("Перейти без сохранения изменений?")) return;
    setDirty(false);
    setPlanning(!planning);
  }
  return (
    <div className="standard-page staff-directory">
      <PageHeading
        title="Сотрудники"
        description="Контакты, организации, должности и личный доступ к работе."
        action={
          canEdit &&
          !error &&
          !loading && (
            <Button
              icon={Plus}
              onClick={() => {
                setOpened("new");
                setTab("profile");
                setEditing(true);
                setDirty(false);
              }}
            >
              Добавить сотрудника
            </Button>
          )
        }
      />
      <div className="staff-org-overview" aria-label="Организации сотрудников">
        {[
          ["all", "Все сотрудники"],
          ...Object.entries(STAFF_ORGANIZATIONS),
          ["unassigned", "Без организации"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`staff-org-chip ${organization === key ? "selected" : ""}`}
            aria-pressed={organization === key}
            onClick={() => setOrganization(key)}
          >
            <Buildings size={20} />
            <span>{label}</span>
            <b>
              {
                rows.filter(
                  (r) =>
                    key === "all" ||
                    (key === "unassigned"
                      ? !r.organization
                      : r.organization === key),
                ).length
              }
            </b>
          </button>
        ))}
      </div>
      <Section
        title="Контактный лист"
        action={
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => setRevision((n) => n + 1)}
          >
            {loading ? "Загружаем…" : "Обновить"}
          </Button>
        }
      >
        <div className="staff-directory-filters">
          <Field label="Поиск">
            <span className="staff-search">
              <MagnifyingGlass size={18} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Имя, почта или должность"
              />
            </span>
          </Field>
          <Field label="Состояние доступа">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Все сотрудники</option>
              <option value="open">Доступ открыт</option>
              <option value="closed">Доступ закрыт</option>
              <option value="no_login">Без входа в OS</option>
              <option value="no_role">Роль не назначена</option>
              <option value="archived">Архив профилей</option>
            </select>
          </Field>
        </div>
        {error && (
          <Notice tone="warning">
            {error}. Учётные записи ниже показаны без полного справочника;
            редактирование профилей недоступно.
          </Notice>
        )}
        {loading && (
          <p role="status" className="muted">
            Загружаем справочник сотрудников…
          </p>
        )}
        {!loading && visible.length === 0 ? (
          <Empty
            title={
              query || organization !== "all" || status !== "all"
                ? "Сотрудники не найдены"
                : "Справочник пока пуст"
            }
            text="Измените фильтры или добавьте профиль сотрудника."
          />
        ) : (
          <div className="staff-card-grid">
            {visible.map((row) => {
              const access = staffAccessStatus(row);
              return (
                <article className="staff-contact-card" key={row.id}>
                  <div className="staff-card-top">
                    <span className="staff-avatar" aria-hidden="true">
                      {row.name
                        ?.split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0])
                        .join("") || <UserCircle size={28} />}
                    </span>
                    <div>
                      <h3>
                        <button
                          className="inline-link"
                          onClick={() => open(row)}
                        >
                          {row.name}
                        </button>
                      </h3>
                      <p>
                        {row.position || "Должность не указана"}
                        <span className="staff-card-org">
                          {STAFF_ORGANIZATIONS[row.organization] ||
                            (row.kind === "profile" ? "Без организации" : "Организация не указана")}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="staff-card-email">
                    <EnvelopeSimple size={17} aria-hidden="true" />
                    <div>
                      {row.email ? (
                        <a href={staffMailto(row.email)}>{row.email}</a>
                      ) : (
                        <span className="muted">Почта не указана</span>
                      )}
                      {row.email && !row.email_verified && (
                        <small className="staff-email-unconfirmed">
                          Адрес не подтверждён
                        </small>
                      )}
                    </div>
                  </div>
                  <div className="staff-card-tags">
                    {row.status === "archived" ? (
                      <Badge>Архив</Badge>
                    ) : (
                      <Badge tone={access.code === "open" ? "positive" : "neutral"}>
                        {access.label}
                      </Badge>
                    )}
                    {row.status === "archived" && !row.userId && (
                      <span>{access.label}</span>
                    )}
                    {row.userId && (access.code !== "no_role" || row.status === "archived") && (
                      <span>{ROLE_LABELS[row.access?.role] || "Роль не назначена"}</span>
                    )}
                  </div>
                  <div className="staff-card-actions">
                    <Button
                      variant="secondary"
                      icon={PencilSimple}
                      onClick={() => open(row)}
                    >
                      Профиль
                    </Button>
                    {(row.userId || (canEdit && row.kind === "profile" && row.status === "active")) && (
                      <Button
                        variant="secondary"
                        icon={LockKey}
                        onClick={() => {
                          open(row);
                          setTab("access");
                        }}
                      >
                        Права и доступ
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Section>
      {current && (
        <Drawer
          title={opened === "new" ? "Новый сотрудник" : current.name}
          kicker={
            STAFF_ORGANIZATIONS[current.organization] || "Профиль сотрудника"
          }
          onClose={() => {
            setOpened(null);
            setDirty(false);
          }}
          dirty={dirty}
        >
          {opened !== "new" && (
            <div className="staff-profile-tabs">
              <button
                type="button"
                aria-pressed={tab === "profile"}
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm("Перейти без сохранения изменений?")
                  ) {
                    setTab("profile");
                    setEditing(false);
                    setDirty(false);
                  }
                }}
              >
                Профиль
              </button>
              <button
                type="button"
                aria-pressed={tab === "access"}
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm("Перейти без сохранения изменений?")
                  ) {
                    setTab("access");
                    setEditing(false);
                    setDirty(false);
                  }
                }}
              >
                Права и доступ
              </button>
            </div>
          )}
          {tab === "profile" ? (
            canEdit && editing && !error ? (
              <ProfileForm
                key={`${opened}:${current.version}`}
                row={current}
                accounts={data.staff || []}
                rows={rows}
                onDirty={setDirty}
                onSaved={() => saved("Профиль сотрудника сохранён")}
              />
            ) : (
              <>
                <ContactDetails row={current} />
                {canEdit && !error && (
                  <Button
                    icon={PencilSimple}
                    variant="secondary"
                    onClick={() => setEditing(true)}
                  >
                    Редактировать профиль
                  </Button>
                )}
              </>
            )
          ) : (
            <>
              <ContactDetails row={current} />
              {current.access?.role && (
                <Section title="Возможности роли">
                  <ul className="staff-permissions">
                    {roleHelp(current.access.role)?.sections.map(([title]) => (
                      <li key={title}>{title}</li>
                    ))}
                  </ul>
                  {!manageAccess && (
                    <p className="muted">
                      Изменять права может полный администратор.
                    </p>
                  )}
                </Section>
              )}
              {canPlan && current.userId && (
                <Button type="button" variant="secondary" onClick={switchEditor}>
                  {planning ? "Перейти к действующим правам" : "Запланированные права"}
                </Button>
              )}
              {canPlan && (planning || !current.userId) ? (
                <StaffPlan
                  key={JSON.stringify([current.id, current.version])}
                  row={current}
                  writable={canEdit}
                  onDirty={setDirty}
                />
              ) : (
                <AccountAccessEditor
                  current={current}
                  manageAccess={manageAccess}
                  accessForm={accessForm}
                  onDirty={setDirty}
                  refresh={async () => {
                    await refresh();
                    setRevision((n) => n + 1);
                  }}
                  onSaved={() => {
                    setOpened(null);
                    setDirty(false);
                    notify("Доступ сотрудника обновлён");
                  }}
                />
              )}
            </>
          )}
        </Drawer>
      )}
      <details className="staff-invitations">
        <summary>Приглашения и существующие входы</summary>
        {children}
      </details>
    </div>
  );
}

// Account access remains usable independently of the optional profile table/request.
export function AccountAccessEditor({
  current,
  manageAccess,
  accessForm,
  onDirty,
  refresh,
  onSaved,
}) {
  if (!current.userId)
    return (
      <Notice>
        Вход в OS ещё не связан с профилем. Сохраните профиль и выберите
        существующий вход. Приглашение нового сотрудника создаётся отдельно
        ниже; без явного действия вход не выдаётся.
      </Notice>
    );
  if (!manageAccess) return null;
  return accessForm({
    staff: { id: current.userId, name: current.name, access: current.access },
    onDirty,
    refresh,
    onSaved,
  });
}
