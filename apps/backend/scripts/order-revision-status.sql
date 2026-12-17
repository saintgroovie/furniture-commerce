-- One row of metadata. No reads from order or revision data.
SELECT current_database() AS database,
       (SELECT count(*)::integer FROM public.mikro_orm_migrations
         WHERE name = 'Migration20261104130000') AS receipts,
       revision.relkind AS revision_kind,
       head.relkind AS head_kind,
       guard.oid IS NOT NULL AS guard_present,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_trigger t
          WHERE t.tgrelid = revision.oid AND t.tgfoid = guard.oid
            AND t.tgname = 'wr_order_revision_immutable'
            AND NOT t.tgisinternal AND t.tgenabled IN ('O', 'A')
            AND t.tgtype = 27
       ) AS active_guard
  FROM (VALUES (1)) AS anchor(n)
  LEFT JOIN pg_catalog.pg_class revision
    ON revision.oid = pg_catalog.to_regclass('public.woodright_order_revision')
  LEFT JOIN pg_catalog.pg_class head
    ON head.oid = pg_catalog.to_regclass('public.woodright_order_revision_head')
  LEFT JOIN pg_catalog.pg_proc guard
    ON guard.oid = pg_catalog.to_regprocedure('public.woodright_order_revision_immutable()');
