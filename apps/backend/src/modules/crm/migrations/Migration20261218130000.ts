import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261218130000 extends Migration {
  async up() {
    this.addSql(`
      set local lock_timeout = '3s';
      set local search_path = public;
      do $$ begin
        if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$' and not (
          current_database() = 'woodright_public_production'
          and coalesce(current_setting('woodright.desk_schema_release',true),'') = 'desk-access-v1-20261218'
          and coalesce(current_setting('woodright.desk_schema_tx',true),'') = txid_current()::text
        ) then
          raise exception 'isolated access acceptance or targeted access release required';
        end if;
        if to_regclass('public.woodright_os_sale') is null
           or to_regclass('public.woodright_order_revision_head') is null
           or (select count(*) from public.mikro_orm_migrations where name='Migration20261214130000') <> 1 then
          raise exception 'recorded sales schema required';
        end if;
      end $$;
      alter table woodright_desk_record add column operating_org text check (operating_org in ('roel','cluster'));
      create index woodright_record_scope on woodright_desk_record(operating_org,entity_type,entity_id);
      create table woodright_work_job(
        order_id text primary key references "order"(id),
        owner_org text not null check(owner_org in ('roel','cluster')),
        seller_id text not null, initiator_id text not null,
        receiver text not null check(receiver in ('roel','cluster')),
        worker_id text not null, version integer not null check(version>0),
        accepted_revision text not null, accepted_hash text not null,
        package jsonb not null, created_at timestamptz not null default now());
      create index woodright_worker_scope on woodright_work_job(worker_id,receiver,order_id);
      create function woodright_guard_work() returns trigger language plpgsql as $$
      begin
        if tg_op='UPDATE' and new.version=old.version+1 and
          (to_jsonb(new)-'worker_id'-'version')=(to_jsonb(old)-'worker_id'-'version') then return new;
        end if;
        raise exception 'Technical package is immutable';
      end $$;
      create trigger woodright_work_no_truncate before truncate on woodright_work_job
        for each statement execute function woodright_guard_work();
      create trigger woodright_accepted_work before update or delete on woodright_work_job
        for each row execute function woodright_guard_work();
    `);
  }
  async down(): Promise<void> {
    throw new Error("Retain assignments and operating scope pending a reviewed forward repair");
  }
}
