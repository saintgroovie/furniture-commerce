export const STAFF_DIRECTORY_SCHEMA = `
do $$ begin
  if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$'
    and not (current_database() = 'woodright_public_production'
      and coalesce(current_setting('woodright.desk_schema_release', true), '') = 'staff-directory-v1-20261210') then
    raise exception 'staff directory requires an isolated database or its targeted release';
  end if;
end $$;
create table woodright_staff_profile (
  id text primary key, name text not null, email text not null default '', email_verified boolean not null default false,
  additional_emails jsonb not null default '[]'::jsonb check (jsonb_typeof(additional_emails) = 'array' and jsonb_array_length(additional_emails) <= 8),
  organization text null check (organization in ('roel','cluster')),
  position text not null, status text not null default 'active' check (status in ('active','archived')),
  user_id text null references "user"(id), version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not email_verified or email <> '')
);
create unique index idx_wr_staff_profile_user on woodright_staff_profile(user_id) where user_id is not null;
create index idx_wr_staff_profile_org_name on woodright_staff_profile(organization, lower(name), id);
`;
