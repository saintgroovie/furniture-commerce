// MikroORM runs this migration and its journal update in a transaction.
export const SALES_SCHEMA = `
set local lock_timeout = '3s';
do $$ begin
  if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$'
    and not (current_database() = 'woodright_public_production'
      and coalesce(current_setting('woodright.desk_schema_release', true), '') = 'desk-sales-v1-20261214') then
    raise exception 'sales migration requires an isolated database or its targeted release';
  end if;
  if to_regclass('public.woodright_order_revision') is null
     or to_regclass('public.woodright_order_revision_head') is null
     or (select count(*) from public.mikro_orm_migrations where name = 'Migration20261104130000') <> 1 then
    raise exception 'the recorded order revision migration is required';
  end if;
end $$;
create table public.woodright_os_sale (
  order_id text primary key references public."order"(id),
  body jsonb not null, updated_at timestamptz not null default now()
);
create table public.woodright_os_sale_log (
  id text primary key, order_id text not null references public.woodright_os_sale(order_id),
  actor_id text not null, version integer not null, action text not null,
  snapshot jsonb not null, created_at timestamptz not null default now(),
  unique(order_id,version)
);
create function public.woodright_sale_log_guard() returns trigger language plpgsql as $$
begin
  raise exception 'sale history is append-only';
end $$;
create trigger woodright_sale_log_guard before update or delete or truncate
  on public.woodright_os_sale_log for each statement execute function public.woodright_sale_log_guard();
`;
