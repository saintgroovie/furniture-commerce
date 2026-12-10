import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  StaffDirectory,
  ProfileForm,
  ContactDetails,
} from "../src/premium/StaffDirectory.jsx";

const row = {
  id: "profile",
  kind: "profile",
  version: 1,
  name: "Тестовый сотрудник",
  email: "unconfirmed@example.test",
  email_verified: false,
  organization: "cluster",
  position: "Раскройщик",
  status: "active",
  userId: "",
  loginEmail: "",
  access: null,
};
test("the editor keeps contact, organization, job and account binding distinct", () => {
  const html = renderToStaticMarkup(
    <ProfileForm
      row={row}
      accounts={[]}
      rows={[row]}
      onSaved={async () => {}}
      onDirty={() => {}}
    />,
  );
  for (const label of [
    "Контактная почта",
    "Организация",
    "Должность",
    "Связанный вход в OS",
    "Без входа в OS",
    "Раскройщик",
  ])
    assert.ok(html.includes(label), label);
  assert.ok(html.includes('type="email"'));
  assert.equal(html.includes('type="password"'), false);
  assert.equal(html.includes('type="checkbox" checked=""'), false);
});
test("an unconfirmed address is visibly uncertain and does not imply a login or role", () => {
  const html = renderToStaticMarkup(<ContactDetails row={row} />);
  for (const label of [
    "Кластер",
    "Адрес нужно подтвердить",
    "Вход не выдан",
    "Не назначена",
  ])
    assert.ok(html.includes(label), label);
});
test("the connected page renders existing accounts without a mock-data fallback or forced invites", () => {
  const data = {
    access: { role: "director", manageStaff: false },
    session: { id: "viewer" },
    staff: [
      {
        id: "worker",
        name: "Тестовый сотрудник",
        email: "staff@example.test",
        access: { role: "production", enabled: true },
      },
    ],
  };
  const html = renderToStaticMarkup(
    <StaffDirectory
      data={data}
      refresh={async () => {}}
      notify={() => {}}
      accessForm={() => null}
    />,
  );
  for (const label of [
    "Контактный лист",
    "Роэл",
    "Кластер",
    "Профиль",
    "Права и доступ",
    "staff@example.test",
  ])
    assert.ok(html.includes(label), label);
  assert.equal(html.includes("Добавить сотрудника"), false);
  assert.equal(html.includes("Создать ссылку-приглашение"), false);
});

test("schema-missing and failed directory loads retain existing account access editing only for authorized administrators", async () => {
  const { AccountAccessEditor } =
    await import("../src/premium/StaffDirectory.jsx");
  const { staffDirectoryPermissions } =
    await import("../src/premium/staff-directory-model.mjs");
  for (const failure of [
    "STAFF_DIRECTORY_REQUIRED",
    "network failure",
    "truncated",
  ]) {
    const permissions = staffDirectoryPermissions({ manageStaff: true }, false);
    const html = renderToStaticMarkup(
      <AccountAccessEditor
        current={{ ...row, userId: "worker" }}
        manageAccess={permissions.manageAccess}
        accessForm={({ staff }) => (
          <button data-account={staff.id}>Сохранить доступ</button>
        )}
      />,
    );
    assert.ok(html.includes("Сохранить доступ"), failure);
    assert.ok(html.includes('data-account="worker"'), failure);
    assert.equal(permissions.editProfiles, false);
  }
  let called = false;
  renderToStaticMarkup(
    <AccountAccessEditor
      current={{ ...row, userId: "worker" }}
      manageAccess={false}
      accessForm={() => {
        called = true;
        return null;
      }}
    />,
  );
  assert.equal(called, false);
});
test("contact details never interpret a legacy address as mailto headers", () => {
  const html = renderToStaticMarkup(
    <ContactDetails
      row={{
        ...row,
        email: "person@example.test?bcc=other%40example.test",
        additional_emails: ["person@example.test#x"],
      }}
    />,
  );
  assert.equal(html.includes('href="mailto:'), false);
});

test("the editor supports an employee with no organization", () => {
  const html = renderToStaticMarkup(
    <ProfileForm
      row={{ ...row, organization: null, position: "Продавец" }}
      rows={[]}
      accounts={[]}
      onSaved={async () => {}}
      onDirty={() => {}}
    />,
  );
  assert.ok(
    html.includes('<option value="" selected="">Без организации</option>'),
  );
  const details = renderToStaticMarkup(
    <ContactDetails row={{ ...row, organization: null }} />,
  );
  assert.ok(details.includes("Без организации"));
});
