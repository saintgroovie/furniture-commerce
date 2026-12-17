"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");

const migration = "Migration20261104130000";
const release = "desk-order-revision-v1-20261104";
const tables = ["woodright_order_revision", "woodright_order_revision_head"];

function validateTarget(url, source, env) {
  const target = new URL(url);
  const database = decodeURIComponent(target.pathname.slice(1));
  if (!["postgres:", "postgresql:"].includes(target.protocol) ||
      [...target.searchParams.keys()].some(key => key !== "sslmode"))
    throw new Error("REFUSED_CONNECTION_PARAMETERS");
  if (/^workspace_it[a-zA-Z0-9_]*$/.test(database) &&
      ["localhost", "127.0.0.1"].includes(target.hostname)) return database;
  if (database !== "woodright_public_production" ||
      env.WOODRIGHT_RUNTIME_ROLE !== "public_production" ||
      env.WOODRIGHT_DATABASE_IDENTITY_ALIAS !== "public_production_db" ||
      env.WOODRIGHT_DESK_SCHEMA_RELEASE !== release ||
      !/^[a-f0-9]{40}$/.test(source || "") ||
      env.WOODRIGHT_BACKEND_SOURCE_SHA !== source)
    throw new Error("REFUSED_REVISION_MIGRATION_TARGET");
  return database;
}

async function run({ source, apply }) {
  const plan = { migrations: [migration], release, tables };
  if (!apply) return { mode: "plan", ...plan };
  const database = validateTarget(process.env.DATABASE_URL, source, process.env);
  const directory = ["../src/modules/crm/migrations", "../dist/src/modules/crm/migrations"]
    .map(part => path.resolve(__dirname, part))
    .find(dir => fs.existsSync(path.join(dir, migration + ".js")));
  if (!directory) throw new Error("COMPILED_MIGRATION_REQUIRED");
  const statusSql = fs.readFileSync(path.join(__dirname, "order-revision-status.sql"), "utf8");
  const { mikroOrmCreateConnection } = require(path.resolve(__dirname,
    "../node_modules/@medusajs/utils/dist/dal/mikro-orm/mikro-orm-create-connection.js"));
  const orm = await mikroOrmCreateConnection({
    clientUrl: process.env.DATABASE_URL, schema: "public", debug: false, snapshot: false,
    driverOptions: { connection: { options:
      "-c search_path=public -c lock_timeout=3s -c statement_timeout=15s -c woodright.desk_schema_release=" + release } },
  }, [], directory);
  try {
    const connection = orm.em.getConnection();
    const [before] = await connection.execute(statusSql);
    if (before.database !== database) throw new Error("DATABASE_IDENTITY_CHANGED");
    if (before.receipts !== 0) throw new Error("REVISION_ALREADY_RECORDED_VERIFY_SCHEMA");
    if (before.revision_kind !== null || before.head_kind !== null || before.guard_present)
      throw new Error("REVISION_OBJECTS_REQUIRE_RECONCILIATION");

    const migrator = orm.getMigrator();
    migrator.on("migrating", event => {
      if (event.name !== migration) throw new Error("UNEXPECTED_REVISION_MIGRATION");
    });
    const applied = await migrator.up({ migrations: [migration] });
    const [after] = await connection.execute(statusSql);
    if (applied.length !== 1 || applied[0].name !== migration ||
        after.database !== database || after.receipts !== 1 ||
        after.revision_kind !== "r" || after.head_kind !== "r" || !after.active_guard)
      throw new Error("REVISION_MIGRATION_RESULT_UNCONFIRMED");
    return { mode: "applied", ...plan };
  } finally {
    await orm.close(true);
  }
}

module.exports = { run, validateTarget };
if (require.main === module) {
  const { values } = parseArgs({options: {
    apply: {type: "boolean", default: false}, source: {type: "string"},
  }});
  run(values).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(/^[A-Z_]+$/.test(error.message) ? error.message : "CHECK_REVISION_MIGRATION_STATE");
    process.exitCode = 1;
  });
}
