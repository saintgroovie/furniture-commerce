"use strict";
const fs = require("node:fs");
const path = require("node:path");

const migration = "Migration20261228160000";
const release = "roel-sync-v1-20261228";
const production = "woodright_public_production";
const prerequisites = ["Migration20261214130000", "Migration20261218130000"];
const plan = { migration, release, prerequisites, tables: ["woodright_roel_sync","woodright_roel_runner"] };
function requireState(ok) {
  if (!ok) throw new Error("ROEL_SYNC_SCHEMA_REFUSED");
}

function target(env, source) {
  const url = new URL(env.DATABASE_URL);
  const database = url.pathname.slice(1);
  requireState(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname && !url.hash &&
    (!url.search || /^\?sslmode=(disable|require|verify-full)$/.test(url.search)));
  const socket = env.WOODRIGHT_ROEL_TEST_SOCKET;
  if (database === "workspace_it_roel_install" && url.hostname === "127.0.0.1") {
    requireState(!env.WOODRIGHT_RUNTIME_ROLE && !env.WOODRIGHT_DATABASE_IDENTITY_ALIAS &&
      /^\/private\/tmp\/wr-roel-install-[a-z0-9_]{8}$/.test(socket || "") && fs.realpathSync(socket) === socket);
    const st = fs.statSync(socket);
    requireState(url.port === "54485" && st.uid === process.getuid() && !(st.mode & 0o077) &&
      fs.statSync(path.join(socket, ".s.PGSQL.54485")).isSocket());
    return { database, socket };
  }
  requireState(!socket && database === production && env.WOODRIGHT_RUNTIME_ROLE === "public_production" &&
    env.WOODRIGHT_DATABASE_IDENTITY_ALIAS === "public_production_db" &&
    env.WOODRIGHT_DESK_SCHEMA_RELEASE === release && env.WOODRIGHT_CUTOVER_LOCK_OK === "1" &&
    /^[a-f0-9]{40}$/.test(source || "") && env.WOODRIGHT_BACKEND_SOURCE_SHA === source);
  return { database };
}

function classify(s) {
  if (!(s.access_ready && s.parents)) return "prerequisite_mismatch";
  if (s.clear && s.receipts === 0) return "clean";
  if (!s.clear && s.receipts === 1 && s.recorded && s.shape && s.constraints_ready && s.index_ready)
    return "installed";
  return "conflict";
}

async function run(args) {
  if (!args.length || (args.length === 1 && args[0] === "--plan")) return { mode: "plan", ...plan };
  const [mode, flag, source] = args;
  requireState(["--status","--apply"].includes(mode) &&
    (args.length === 1 || (args.length === 3 && flag === "--source" && /^[a-f0-9]{40}$/.test(source))));
  const { database, socket } = target(process.env, source);
  const apply = mode === "--apply";
  const dirs = ["../src/modules/crm/migrations","../dist/src/modules/crm/migrations"]
    .map(part => path.resolve(__dirname, part))
    .filter(dir => fs.existsSync(path.join(dir, migration + ".js")));
  requireState(dirs.length === 1);
  const status = fs.readFileSync(path.join(__dirname, "roel-sync-status.sql"), "utf8");
  const accessStatus = fs.readFileSync(path.join(__dirname, "access-status.sql"), "utf8");
  const { classify: prior } = require("./access-migration.cjs");
  // The installed Medusa helper counts the initial attempt in maxRetries.
  process.env.__MEDUSA_DB_CONNECTION_MAX_RETRIES = "1";
  const { mikroOrmCreateConnection } = require(path.resolve(__dirname,
    "../node_modules/@medusajs/utils/dist/dal/mikro-orm/mikro-orm-create-connection.js"));
  const orm = await mikroOrmCreateConnection({
    clientUrl: process.env.DATABASE_URL, schema: "public", debug: false, snapshot: false,
    pool: { min: 0, max: 3 },
    driverOptions: { connection: {
      ...(socket ? {host:socket} : {}),
      options: "-c lock_timeout=3000 -c statement_timeout=" + (apply ? 15000 : 5000),
    } },
  }, [], dirs[0]);
  try {
    const opts = orm.config.get("migrations");
    requireState(opts.transactional && opts.allOrNothing && !opts.disableForeignKeys &&
      opts.tableName === "mikro_orm_migrations");
    return await orm.em.getConnection().transactional(async tx => {
      if (!apply) await tx.raw("set transaction read only");
      await tx.raw("set local search_path = pg_catalog, public, pg_temp");
      const one = async sql => {
        const { rows } = await tx.raw(sql);
        requireState(rows.length === 1);
        return rows[0];
      };
      const inspect = async () => ({
        access_ready: prior(await one(accessStatus)) === "installed",
        ...await one(status),
      });
      const identity = await one("select current_database() as db, current_setting('transaction_read_only') as ro");
      requireState(identity.db === database && identity.ro === (apply ? "off" : "on"));
      if (!apply) {
        const state = await inspect();
        return {mode:"status", migration, state:classify(state), checks:state};
      }
      requireState((await one("select pg_try_advisory_xact_lock(hashtext('woodright.desk_schema')) as acquired")).acquired);
      await tx.raw("lock table public.mikro_orm_migrations in share row exclusive mode nowait");
      await tx.raw("lock table public.woodright_invoice, public.woodright_os_sale, public.woodright_desk_record in access share mode nowait");
      requireState(classify(await inspect()) === "clean");
      const ledger = "select count(*)::int as n from public.mikro_orm_migrations";
      const before = (await one(ledger)).n;
      await tx.raw("select set_config('woodright.desk_schema_release', ?, true), " +
        "set_config('woodright.desk_schema_tx', txid_current()::text, true)", [release]);
      const migrator = orm.getMigrator();
      migrator.on("migrating", event => requireState(event.name === migration));
      const applied = await migrator.up({ migrations:[migration], transaction:tx });
      requireState(applied.length === 1 && applied[0].name === migration);
      const checks = await inspect();
      requireState(classify(checks) === "installed" && (await one(ledger)).n === before + 1);
      requireState((await one("select not exists(select 1 from public.woodright_roel_sync) and not exists(select 1 from public.woodright_roel_runner) as empty")).empty);
      return {mode:"applied", migration, checks};
    });
  } finally {
    await orm.close(true);
  }
}

module.exports = {run, target, classify};
if (require.main === module) {
  run(process.argv.slice(2)).then(result => {
    console.log(JSON.stringify(result));
    if (result.mode === "status" && !["clean","installed"].includes(result.state)) process.exitCode = 2;
  }).catch(() => {
    console.error("STOP_VERIFY_ROEL_SYNC_SCHEMA_STATUS");
    process.exitCode = 1;
  });
}
