import assert from "node:assert/strict";
import { test } from "node:test";
import {
  directoryPermission,
  staffProfileInput,
  saveStaffProfile,
} from "./staff-directory";
import { routeAllowed, type StaffAccess } from "./staff-access";

const profile = {
  name: "Тестовый сотрудник",
  email: "person@example.test",
  emailVerified: false,
  organization: "roel",
  position: "Логист",
  status: "active",
  userId: null,
};
const access: StaffAccess = {
  actorId: "admin",
  role: "god",
  enabled: true,
  version: 1,
};
function sqlFor({
  actorRole = "god",
  oldVersion = 2,
  duplicate = false,
  activeUser = false,
} = {}) {
  const writes: string[] = [];
  const sql: any = {
    transaction: async (fn: any) => fn(sql),
    raw: async (q: string, args: any[] = []) => {
      if (q.includes("to_regclass"))
        return { rows: [{ directory: "woodright_staff_profile" }] };
      if (q.includes("select fingerprint")) return { rows: [] };
      if (q.includes('select id, metadata from "user"'))
        return {
          rows: [
            {
              id: args[0],
              metadata: {
                woodright_access: {
                  role: args[0] === "admin" ? actorRole : "seller",
                  enabled: args[0] === "admin" || activeUser,
                  version: 1,
                },
              },
            },
          ],
        };
      if (q.startsWith("select * from woodright_staff_profile"))
        return { rows: [{ id: "profile", version: oldVersion }] };
      if (
        /^(insert into woodright_staff_profile|update woodright_staff_profile)/.test(
          q,
        )
      ) {
        if (duplicate)
          throw Object.assign(new Error("private constraint detail"), {
            code: "23505",
          });
        writes.push(q);
        return { rows: [{ id: "profile", version: oldVersion + 1 }] };
      }
      return { rows: [] };
    },
  };
  return { sql, writes };
}
test("directory data and writes are role gated, including direct backend calls", () => {
  for (const role of ["seller", "production", "accountant"]) {
    assert.throws(() => directoryPermission(role), { code: "ROLE_FORBIDDEN" });
    assert.equal(
      routeAllowed(role as any, "GET", "/admin/woodright/desk/staff-directory"),
      false,
    );
  }
  directoryPermission("director");
  assert.throws(() => directoryPermission("director", true), {
    code: "ROLE_FORBIDDEN",
  });
  assert.equal(
    routeAllowed("director", "POST", "/admin/woodright/desk/staff-directory"),
    false,
  );
  directoryPermission("god", true);
});
test("contact editing cannot smuggle privileges or turn unknown addresses into verified ones", () => {
  for (const extra of [
    { role: "god" },
    { enabled: true },
    { metadata: { woodright_access: { role: "god" } } },
    { password: "not-a-real-password" },
  ])
    assert.throws(() => staffProfileInput({ ...profile, ...extra }), {
      code: "INVALID_STAFF_PROFILE",
    });
  assert.throws(
    () => staffProfileInput({ ...profile, email: "", emailVerified: true }),
    { code: "INVALID_EMAIL_STATE" },
  );
  assert.throws(() => staffProfileInput({ ...profile, email: "bad email" }), {
    code: "INVALID_EMAIL",
  });
  assert.throws(
    () => staffProfileInput({ ...profile, organization: "unknown" }),
    { code: "INVALID_ORGANIZATION" },
  );
  const p = staffProfileInput({ ...profile, email: " Person@Example.Test " });
  assert.equal(p.email, "person@example.test");
  assert.equal(p.emailVerified, false);
  assert.equal(p.userId, null);
  assert.deepEqual(
    staffProfileInput({
      ...profile,
      additionalEmails: [" Secondary@Example.Test "],
    }).additionalEmails,
    ["secondary@example.test"],
  );
  assert.throws(
    () =>
      staffProfileInput({
        ...profile,
        additionalEmails: ["person@example.test"],
      }),
    { code: "INVALID_EMAIL" },
  );
  assert.throws(
    () =>
      staffProfileInput({
        ...profile,
        additionalEmails: Array(9).fill("extra@example.test"),
      }),
    { code: "INVALID_EMAIL" },
  );
});
test("revoked admin cannot finish a previously opened profile editor", async () => {
  const { sql, writes } = sqlFor({ actorRole: "director" });
  await assert.rejects(
    saveStaffProfile(sql, access, {
      intent: "profile.create",
      expectedVersion: 0,
      key: "operation-key-0001",
      profile,
    }),
    { code: "ROLE_FORBIDDEN" },
  );
  assert.equal(writes.length, 0);
});
test("a stale profile cannot overwrite another administrator's edit", async () => {
  const { sql, writes } = sqlFor({ oldVersion: 3 });
  await assert.rejects(
    saveStaffProfile(sql, access, {
      intent: "profile.update",
      id: "profile",
      expectedVersion: 2,
      key: "operation-key-0002",
      profile,
    }),
    { code: "STALE_VERSION" },
  );
  assert.equal(writes.length, 0);
});
test("active logins must be closed before archiving; profile saves never issue access writes", async () => {
  const { sql, writes } = sqlFor({ activeUser: true });
  await assert.rejects(
    saveStaffProfile(sql, access, {
      intent: "profile.update",
      id: "profile",
      expectedVersion: 2,
      key: "operation-key-0003",
      profile: { ...profile, userId: "worker", status: "archived" },
    }),
    { code: "CLOSE_ACCESS_FIRST" },
  );
  assert.equal(writes.length, 0);
  await saveStaffProfile(sql, access, {
    intent: "profile.update",
    id: "profile",
    expectedVersion: 2,
    key: "operation-key-0004",
    profile,
  });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].includes('update "user"'), false);
});
test("two profiles cannot bind one login and constraint details are not disclosed", async () => {
  const { sql } = sqlFor({ duplicate: true });
  await assert.rejects(
    saveStaffProfile(sql, access, {
      intent: "profile.create",
      expectedVersion: 0,
      key: "operation-key-0005",
      profile: { ...profile, userId: "worker" },
    }),
    { code: "STAFF_ACCOUNT_ALREADY_LINKED" },
  );
});

test("primary and additional contacts reject URI headers, encoded recipients and separators", () => {
  for (const email of [
    "person@example.test?bcc=other%40example.test",
    "person@example.test#fragment",
    "person%3Fbcc%3Dother@example.test",
    "person@example.test%0d%0abcc:other@example.test",
    "person@example.test,other@example.test",
    "person@example.test;other@example.test",
    "Person <person@example.test>",
    "person@example.test\r\nBcc: other@example.test",
  ]) {
    assert.throws(() => staffProfileInput({ ...profile, email }), {
      code: "INVALID_EMAIL",
    });
    assert.throws(
      () => staffProfileInput({ ...profile, additionalEmails: [email] }),
      { code: "INVALID_EMAIL" },
    );
  }
  assert.equal(
    staffProfileInput({ ...profile, email: "first.last+work@example.test" })
      .email,
    "first.last+work@example.test",
  );
});

test("a profile can explicitly have no organization, without inventing a company or granting access", () => {
  for (const organization of [null, ""]) {
    const parsed = staffProfileInput({
      ...profile,
      organization,
      userId: null,
    });
    assert.equal(parsed.organization, null);
    assert.equal(parsed.userId, null);
  }
  assert.throws(
    () => staffProfileInput({ ...profile, organization: "sales-company" }),
    { code: "INVALID_ORGANIZATION" },
  );
});
