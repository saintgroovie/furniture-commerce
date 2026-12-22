import { Migration } from "@medusajs/framework/mikro-orm/migrations";

// No changes to accounts, profiles or invitations. Only a targeted transaction in production.
export class Migration20261218160000 extends Migration {
  async up() {
    this.addSql(`
      set local lock_timeout = '3s';
      set local search_path = public;
      do $$ begin
        if current_database() !~ '^workspace_it[a-zA-Z0-9_]*$' then
          if current_database() <> 'woodright_public_production'
             or coalesce(current_setting('woodright.desk_schema_release',true),'') <> 'staff-plan-v1-20261218'
             or coalesce(current_setting('woodright.desk_schema_tx',true),'') <> txid_current()::text
             or (select count(*) from public.mikro_orm_migrations where name='Migration20261218130000') <> 1
          then raise exception 'targeted staff plan transaction required';
          end if;
        end if;
      end $$;
      create table woodright_staff_plan (
        profile_id text primary key references woodright_staff_profile(id),
        profile_version integer not null check (profile_version > 0),
        version integer not null check (version > 0),
        plan jsonb check (plan is null or jsonb_typeof(plan) = 'object'),
        updated_at timestamptz not null default now()
      );
    `);
  }
  async down(): Promise<void> {
    throw new Error("Retain staff plans and versions pending reviewed forward repair");
  }
}
