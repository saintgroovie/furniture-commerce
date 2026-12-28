import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261228160000 extends Migration {
  async up() {
    this.addSql(`
      set local lock_timeout = '3s';
      set local search_path = public;
      do $$ begin
        if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$' and not (
          current_database() = 'woodright_public_production'
          and coalesce(current_setting('woodright.desk_schema_release',true),'') = 'roel-sync-v1-20261228'
          and coalesce(current_setting('woodright.desk_schema_tx',true),'') = txid_current()::text
          and (select count(*) from public.mikro_orm_migrations where name='Migration20261214130000') = 1
        ) then raise exception 'targeted ROEL sync transaction required'; end if;
      end $$;
      create table public.woodright_roel_sync (
        invoice_id text primary key references public.woodright_invoice(id) on delete cascade,
        attempted_at timestamptz not null default now(),
        due_at timestamptz not null,
        failures integer not null default 0 check (failures between 0 and 6),
        state text not null check (state in ('ok','failed','unmatched','blocked','changed')),
        scope_key text,
        checked_at timestamptz,
        report jsonb,
        check ((report is null and checked_at is null and state <> 'ok') or
               (report is not null and jsonb_typeof(report) = 'object' and checked_at is not null
                and scope_key is not null and state in ('ok','failed')))
      );
      create table public.woodright_roel_runner (
        id integer primary key check (id=1),
        token uuid not null,
        until_at timestamptz not null,
        cursor_id text not null default ''
      );
    `);
  }
  async down(): Promise<void> {
    throw new Error("Disable the worker first. Retain the last reconciliations for reviewed removal.");
  }
}
