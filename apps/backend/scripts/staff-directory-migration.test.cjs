const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  validateTarget,
  run,
  MIGRATION,
  RELEASE,
  TABLES,
} = require("./staff-directory-migration.cjs");
test("plan is inert and names exactly one additive migration/table", async () => {
  const plan = await run({ apply: false });
  assert.equal(plan.mode, "plan");
  assert.deepEqual(plan.migrations, [MIGRATION]);
  assert.deepEqual(TABLES, ["woodright_staff_profile"]);
});
test("production is refused without exact source and targeted release identity", () => {
  const url = "postgresql://localhost/woodright_public_production";
  const source = "a".repeat(40);
  assert.throws(() => validateTarget(url, source, {}), /REFUSED/);
  const env = {
    WOODRIGHT_RUNTIME_ROLE: "public_production",
    WOODRIGHT_DATABASE_IDENTITY_ALIAS: "public_production_db",
    WOODRIGHT_DESK_SCHEMA_RELEASE: RELEASE,
    WOODRIGHT_BACKEND_SOURCE_SHA: source,
  };
  assert.equal(validateTarget(url, source, env), "woodright_public_production");
  assert.throws(() => validateTarget(url, "b".repeat(40), env), /REFUSED/);
  assert.throws(
    () =>
      validateTarget(url, source, {
        ...env,
        WOODRIGHT_DESK_SCHEMA_RELEASE: "desk-team-v1-20261021",
      }),
    /REFUSED/,
  );
  assert.throws(
    () => validateTarget("postgresql://localhost/unrelated", source, env),
    /REFUSED/,
  );
});
