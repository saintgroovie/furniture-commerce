export const ORDER_REVISION_SCHEMA = `
do $$ begin
  if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$'
    and not (current_database() = 'woodright_public_production'
      and coalesce(current_setting('woodright.desk_schema_release', true), '') = 'desk-order-revision-v1-20261104') then
    raise exception 'order revision migration requires an isolated database or targeted release';
  end if;
end $$;
create table woodright_order_revision (
  id text primary key,
  order_id text not null,
  number integer not null check (number >= 0),
  kind text not null check (kind in ('baseline','proposal')),
  content jsonb not null,
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  reason text not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  approved_by text null,
  approved_at timestamptz null,
  unique(order_id, number),
  unique(order_id, id),
  check ((approved_by is null) = (approved_at is null)),
  check (kind <> 'baseline' or (number = 0 and approved_at is null))
);
create table woodright_order_revision_head (
  order_id text primary key,
  version integer not null default 0 check (version >= 0),
  baseline_id text not null,
  approved_id text null,
  pending_id text null,
  native_hash text not null check (native_hash ~ '^[a-f0-9]{64}$'),
  foreign key(order_id,baseline_id) references woodright_order_revision(order_id,id),
  foreign key(order_id,approved_id) references woodright_order_revision(order_id,id),
  foreign key(order_id,pending_id) references woodright_order_revision(order_id,id)
);
create function woodright_order_revision_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'saved order revisions cannot be deleted'; end if;
  if row(new.id,new.order_id,new.number,new.kind,new.content,new.content_hash,new.reason,new.created_by,new.created_at)
    is distinct from row(old.id,old.order_id,old.number,old.kind,old.content,old.content_hash,old.reason,old.created_by,old.created_at) then
    raise exception 'saved order revision content is immutable';
  end if;
  if old.approved_at is not null and row(new.approved_by,new.approved_at) is distinct from row(old.approved_by,old.approved_at) then
    raise exception 'saved order revision approval is immutable';
  end if;
  return new;
end $$;
create trigger wr_order_revision_immutable before update or delete on woodright_order_revision
  for each row execute function woodright_order_revision_immutable();
`;
