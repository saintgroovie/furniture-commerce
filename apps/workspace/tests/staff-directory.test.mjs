import { test } from "node:test";
import assert from "node:assert/strict";
import {
  directoryRows,
  staffAccessStatus,
  filterDirectory,
} from "../src/premium/staff-directory-model.mjs";
const profiles = [
  {
    id: "p1",
    name: "Профиль без входа",
    email: "unknown@example.test",
    email_verified: false,
    organization: "roel",
    position: "Бухгалтер",
    status: "active",
    user_id: null,
  },
  {
    id: "p2",
    name: "Сотрудник склада",
    email: "contact@example.test",
    organization: "cluster",
    position: "Логист",
    status: "active",
    user_id: "u1",
    login_email: "login@example.test",
    access: { role: "production", enabled: true },
  },
];
test("profiles without accounts remain visible, and email matching never links or grants access", () => {
  const rows = directoryRows(profiles, [
    { id: "u1", name: "Сотрудник", email: "login@example.test" },
    { id: "u2", name: "Непривязанный вход", email: "unknown@example.test" },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(staffAccessStatus(rows[0]).code, "no_login");
  assert.equal(rows[1].loginEmail, "login@example.test");
  assert.equal(rows[1].email, "contact@example.test");
  assert.equal(rows[2].organization, "");
  assert.equal(rows[0].email_verified, false);
});
test("organization, position, contact and login search compose without changing the source", () => {
  const rows = directoryRows(profiles, []);
  assert.deepEqual(
    filterDirectory(rows, { query: "ЛОГИСТ", organization: "cluster" }).map(
      (r) => r.id,
    ),
    ["p2"],
  );
  assert.deepEqual(
    filterDirectory(rows, {
      query: "login@example.test",
      organization: "roel",
    }),
    [],
  );
  assert.equal(filterDirectory(rows, { status: "no_login" }).length, 1);
  assert.equal(profiles[0].user_id, null);
});
test("expired, invalid and disabled access never shows open", () => {
  const row = {
    userId: "worker",
    access: { role: "seller", enabled: true, expiresAt: "bad-date" },
  };
  assert.equal(staffAccessStatus(row).code, "closed");
  row.access.expiresAt = "2000-01-01T00:00:00Z";
  assert.equal(staffAccessStatus(row).code, "closed");
  row.access.expiresAt = null;
  assert.equal(staffAccessStatus(row).code, "open");
  row.access.enabled = false;
  assert.equal(staffAccessStatus(row).code, "closed");
});

test("directory outages disable profile edits without disabling independently authorized access controls", async () => {
  const { staffDirectoryPermissions } =
    await import("../src/premium/staff-directory-model.mjs");
  for (const unavailable of [false, undefined]) {
    assert.deepEqual(
      staffDirectoryPermissions({ manageStaff: true }, unavailable),
      { manageAccess: true, editProfiles: false },
    );
    assert.deepEqual(
      staffDirectoryPermissions({ manageStaff: false }, unavailable),
      { manageAccess: false, editProfiles: false },
    );
  }
  assert.deepEqual(staffDirectoryPermissions({ manageStaff: true }, true), {
    manageAccess: true,
    editProfiles: true,
  });
});
test("mailto contains exactly one encoded bare mailbox, with unsafe legacy data left unlinked", async () => {
  const { staffMailto } =
    await import("../src/premium/staff-directory-model.mjs");
  assert.equal(
    staffMailto("first.last+work@example.test"),
    "mailto:first.last%2Bwork%40example.test",
  );
  for (const email of [
    "person@example.test?bcc=other%40example.test",
    "person@example.test#x",
    "person%3Fbcc%3Dx@example.test",
    "person@example.test,other@example.test",
    "person@example.test;other@example.test",
  ]) {
    assert.equal(staffMailto(email), undefined);
  }
});

test("employees outside both organizations remain searchable in the no-organization group", () => {
  const rows = directoryRows(
    [
      {
        id: "p-none",
        name: "Тестовый продавец",
        organization: null,
        position: "Продавец",
        user_id: null,
      },
    ],
    [],
  );
  assert.equal(
    filterDirectory(rows, { organization: "unassigned", query: "продавец" })
      .length,
    1,
  );
  assert.equal(filterDirectory(rows, { organization: "roel" }).length, 0);
  assert.equal(filterDirectory(rows, { organization: "cluster" }).length, 0);
});
