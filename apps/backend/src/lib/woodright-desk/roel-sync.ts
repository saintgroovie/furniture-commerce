import { randomUUID } from "node:crypto";
import { DeskError, type Sql } from "./commands";
import { roelOrder, orderReader } from "./roel-order";
import { serverReader, type Order, type Reader } from "./roel-source";

type Candidate = { id: string; source_type: string; source_id: string };
type Outcome = "ok" | "changed" | "blocked" | "unmatched" | "failed";
const claim = `insert into public.woodright_roel_runner(id,token,until_at)
  values(1,?,clock_timestamp()+interval '80 seconds')
  on conflict(id) do update set token=excluded.token,until_at=excluded.until_at
  where woodright_roel_runner.until_at <= clock_timestamp()
  returning cursor_id`;
// Keyset walk wraps even when all higher keys are still in backoff.
// No client-side page or open-order filter. Requests have no approved sale yet.
const due = `select i.id, i.source_type, i.source_id
  from public.woodright_invoice i
  join public.woodright_desk_record r on r.entity_id=i.source_id
    and r.entity_type=i.source_type and r.operating_org='roel'
  left join public.woodright_roel_sync x on x.invoice_id=i.id
  where i.deleted_at is null and i.status='registered'
    and (x.due_at is null or x.due_at<=now())
  order by (i.id<=?),i.id limit 64`;

async function inspect(db: Sql, item: Candidate, reader: Reader, lookup?: Awaited<ReturnType<typeof orderReader>>) {
  if (item.source_type !== "order") return { state: "unmatched" } as const;
  try {
    const order = lookup ? lookup(item.source_id,item.id) : await roelOrder(db,item.source_id,item.id);
    if (!order.approved) return { state: "blocked" } as const;
    const key = reader.key(order);
    return key ? { state: "ready", order, key } as const : { state: "unmatched" } as const;
  } catch (e) {
    if (e instanceof DeskError && e.status === 403) return { state: "blocked" } as const;
    throw e;
  }
}
async function record(db: Sql, id: string, state: Outcome, key: string|null, report: object|null) {
  // Retain a last success only for the exact same OS version and trusted pair.
  await db.raw(`insert into public.woodright_roel_sync as x
    (invoice_id,state,scope_key,checked_at,report,failures,due_at)
    values (?,?,?,case when ? then now() end,?::jsonb,?,now()+?::int*interval '1 minute')
    on conflict(invoice_id) do update set
      attempted_at=now(), state=excluded.state, scope_key=excluded.scope_key,
      checked_at=case when excluded.state='failed' and x.scope_key=excluded.scope_key
        then x.checked_at else excluded.checked_at end,
      report=case when excluded.state='failed' and x.scope_key=excluded.scope_key
        then x.report else excluded.report end,
      failures=case when excluded.state='failed' and x.scope_key=excluded.scope_key
        then least(6,x.failures+1) else excluded.failures end,
      due_at=case when excluded.state='failed' and x.scope_key=excluded.scope_key
        then now()+least(30,power(2,x.failures)) * interval '1 minute' else excluded.due_at end`,
    [id,state,key,state==="ok",report ? JSON.stringify(report) : null,
      state==="failed" ? 1 : 0,state==="ok" ? 5 : state==="failed" || state==="changed" ? 1 : 10]);
}

export async function syncRoel(sql: Sql, open: () => Promise<Reader> = serverReader) {
  const token = randomUUID();
  const slot = (await sql.raw(claim,[token])).rows[0];
  if (!slot) return;
  const deadline = Date.now()+45000;
  try {
    const batch = (await sql.raw(due,[slot.cursor_id])).rows as Candidate[];
    let remote = 0;
    for (const item of batch) {
      if (Date.now() >= deadline || remote >= 16) break;
      // Commit the traversal cursor first. Even a malformed OS row cannot starve the rest.
      // An interrupted row remains due and will be visited again after wraparound.
      const turn = await sql.raw(`update public.woodright_roel_runner set cursor_id=?
        where id=1 and token=? and until_at>clock_timestamp() returning id`,[item.id, token]);
      if (!turn.rows.length) return;
      const reader = await open();
      const before = await sql.transaction(async db => {
        await db.raw("set transaction isolation level repeatable read, read only");
        await db.raw("set local statement_timeout = '3000ms'");
        return inspect(db,item,reader);
      });
      let report: object|null = null;
      let state: Outcome;
      let key: string|null = null;
      if (before.state === "ready") {
        if (Date.now() >= deadline) break;
        // Don't spend a network call under an expired lease. No transaction held over OData.
        const owns = await sql.raw(`select 1 from public.woodright_roel_runner
          where id=1 and token=? and until_at>clock_timestamp()+interval '15 seconds'`,[token]);
        if (!owns.rows.length) return;
        remote++;
        key = before.key;
        try {
          report = await reader.read(before.order,AbortSignal.timeout(12000));
        } catch { report = null; }
        state = report ? "ok" : "failed";
      } else state = before.state;
      const current = key ? await open() : reader;
      const saved = await sql.transaction(async db => {
        await db.raw("set transaction isolation level repeatable read");
        await db.raw("set local statement_timeout = '3000ms'");
        const fence = await db.raw(`select id from public.woodright_roel_runner
          where id=1 and token=? and until_at>clock_timestamp() for update`,[token]);
        if (!fence.rows.length) return false;
        if (key) {
          const after = await inspect(db,item,current);
          if (after.state !== "ready" || after.key !== key) {
            state = "changed"; report = null; key = null;
          }
        }
        await record(db,item.id,state,key,report);
        return true;
      });
      if (!saved) break;
    }
  } finally {
    await sql.raw("update public.woodright_roel_runner set until_at=clock_timestamp() where id=1 and token=?", [token]);
  }
}

export async function savedReport(db: Sql, s: Order, reader: Reader) {
  if (!s.approved) return { state:"decision" };
  if (!s.invoice) return { state:"invoice" };
  if (!reader.key(s)) return { state:"unmatched" };
  const row = (await db.raw(`select state,scope_key,checked_at,report,
      checked_at < now()-interval '30 minutes' as stale
      from public.woodright_roel_sync where invoice_id=?`,[s.invoice.id])).rows[0];
  return stored(s,reader,row);
}
function stored(s:Order, reader:Reader, row:Record<string,any>|undefined) {
  const key = reader.key(s);
  if (!key) return { state:"unmatched" };
  if (!row || row.scope_key !== key) return { state:"pending" };
  if (!row.report || !row.checked_at) return { state:"failed" };
  return { state:"snapshot", source:"roel-live", checkedAt:row.checked_at, report:row.report,
    freshness:row.state !== "ok" ? "failed" : row.stale ? "stale" : "fresh" };
}

// A list refresh reads the cache only. A stale list revision cannot read a newer bill.
export async function badges(db: Sql, requested: string, reader: Reader) {
  const versions = new Map(requested.split(",").map(entry => {
    const [id,v] = entry.split(":");
    return [id, Number(v)];
  }));
  const items = (await db.raw(`select i.id, i.version, i.source_type, i.source_id,
      x.state,x.scope_key,x.checked_at,x.report,x.checked_at < now()-interval '30 minutes' as stale
    from public.woodright_invoice i
    join public.woodright_desk_record r on r.entity_id=i.source_id and r.entity_type=i.source_type
    left join public.woodright_roel_sync x on x.invoice_id=i.id
    where r.operating_org='roel' and i.deleted_at is null and i.status='registered'
      and i.id=any(?::text[])`,[Array.from(versions.keys())])).rows;
  const lookup = await orderReader(db,items.filter(i=>i.source_type==="order").map(i=>i.source_id));
  const rows = [];
  for (const i of items) {
    if (versions.get(i.id) !== i.version) continue;
    const entry = await inspect(db,i as Candidate,reader,lookup);
    if (entry.state !== "ready") {
      rows.push({ id:i.id, state:entry.state });
      continue;
    }
    const result = stored(entry.order,reader,i);
    if (result.state !== "snapshot" || !result.report || result.freshness !== "fresh") {
      rows.push({ id:i.id, state:result.freshness || result.state });
      continue;
    }
    rows.push({id:i.id, state:"snapshot", incoming:result.report.incoming, shipped:result.report.shipped});
  }
  return { enabled:true, rows };
}
