-- H2-H2D Package A: remove only dangerous table privileges from client roles.
-- This migration does not change row DML grants, RLS, policies, schema, or data.
-- Apply first in isolated staging; the preflight intentionally requires the
-- exact 12 direct grants in the approved baseline and fails closed on drift.

BEGIN;

DO $h2h2d_preflight$
DECLARE
  v_direct_count integer;
  v_distinct_direct_count integer;
BEGIN
  IF to_regclass('public.chats') IS NULL
     OR to_regclass('public.messages') IS NULL THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: public.chats or public.messages is missing';
  END IF;

  IF to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL
     OR to_regrole('postgres') IS NULL
     OR to_regrole('service_role') IS NULL THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: an expected database role is missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND (c.relkind <> 'r' OR pg_get_userbyid(c.relowner) <> 'postgres')
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: table kind or owner differs from baseline';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND (
        (c.relname = 'chats' AND (c.relrowsecurity OR c.relforcerowsecurity))
        OR (c.relname = 'messages' AND (NOT c.relrowsecurity OR c.relforcerowsecurity))
      )
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: RLS/FORCE RLS differs from the approved baseline';
  END IF;

  SELECT count(*), count(DISTINCT (c.relname, grantee.rolname, a.privilege_type))
    INTO v_direct_count, v_distinct_direct_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL aclexplode(c.relacl) a
  JOIN pg_roles grantee ON grantee.oid = a.grantee
  WHERE n.nspname = 'public'
    AND c.relname IN ('chats', 'messages')
    AND grantee.rolname IN ('anon', 'authenticated')
    AND a.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER');

  IF v_direct_count <> 12 OR v_distinct_direct_count <> 12 THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: expected exactly 12 distinct direct client grants; found % grants / % distinct',
      v_direct_count, v_distinct_direct_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    JOIN pg_roles grantee ON grantee.oid = a.grantee
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND grantee.rolname IN ('anon', 'authenticated')
      AND a.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
      AND a.is_grantable
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: unexpected grant option on a client privilege';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND a.grantee = 0
      AND a.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: PUBLIC has a dangerous table privilege';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute col
      ON col.attrelid = c.oid
     AND col.attnum > 0
     AND NOT col.attisdropped
    CROSS JOIN LATERAL aclexplode(col.attacl) a
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND a.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
      AND (
        a.grantee = 0
        OR a.grantee = to_regrole('anon')::oid
        OR a.grantee = to_regrole('authenticated')::oid
      )
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: unexpected dangerous column ACL';
  END IF;

  -- A privilege inherited from another role would survive a direct REVOKE.
  -- Require the baseline's client grants to be direct-only; post-checks below
  -- independently verify that no effective privilege remains.
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND a.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
      AND a.grantee NOT IN (to_regrole('anon')::oid, to_regrole('authenticated')::oid, 0)
      AND (
        pg_has_role('anon', a.grantee, 'USAGE')
        OR pg_has_role('authenticated', a.grantee, 'USAGE')
      )
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: dangerous privilege is inherited by a client role';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute col
      ON col.attrelid = c.oid
     AND col.attnum > 0
     AND NOT col.attisdropped
    CROSS JOIN LATERAL aclexplode(col.attacl) a
    WHERE n.nspname = 'public'
      AND c.relname IN ('chats', 'messages')
      AND a.privilege_type = 'REFERENCES'
      AND a.grantee NOT IN (to_regrole('anon')::oid, to_regrole('authenticated')::oid, 0)
      AND (
        pg_has_role('anon', a.grantee, 'USAGE')
        OR pg_has_role('authenticated', a.grantee, 'USAGE')
      )
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: column REFERENCES privilege is inherited by a client role';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('anon', 'public.chats'),
      ('authenticated', 'public.chats'),
      ('anon', 'public.messages'),
      ('authenticated', 'public.messages')
    ) AS roles(role_name, table_name)
    CROSS JOIN (VALUES ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS p(privilege_name)
    WHERE NOT has_table_privilege(roles.role_name, roles.table_name, p.privilege_name)
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: expected dangerous privilege is not effective';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES ('anon', 'public.chats'), ('authenticated', 'public.chats'),
                 ('anon', 'public.messages'), ('authenticated', 'public.messages'))
      AS roles(role_name, table_name)
    WHERE NOT has_any_column_privilege(roles.role_name, roles.table_name, 'REFERENCES')
  ) THEN
    RAISE EXCEPTION
      'H2-H2D preflight failed: expected REFERENCES is not effective at table/column scope';
  END IF;
END
$h2h2d_preflight$;

-- Snapshot the complete expanded table ACL. Post-check permits only removal of
-- the 12 approved anon/authenticated privilege entries. This also proves the
-- postgres and service_role ACL entries are unchanged.
CREATE TEMP TABLE _h2h2d_table_acl_before ON COMMIT DROP AS
SELECT
  c.relname,
  a.grantor,
  a.grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
WHERE n.nspname = 'public'
  AND c.relname IN ('chats', 'messages');

-- Preserve all explicit column ACLs, including any unrelated ACLs.
CREATE TEMP TABLE _h2h2d_column_acl_before ON COMMIT DROP AS
SELECT
  c.relname,
  col.attname,
  a.grantor,
  a.grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute col
  ON col.attrelid = c.oid
 AND col.attnum > 0
 AND NOT col.attisdropped
CROSS JOIN LATERAL aclexplode(col.attacl) a
WHERE n.nspname = 'public'
  AND c.relname IN ('chats', 'messages');

CREATE TEMP TABLE _h2h2d_privileges_before ON COMMIT DROP AS
SELECT
  roles.role_name,
  roles.table_name,
  p.privilege_name,
  has_table_privilege(roles.role_name, roles.table_name, p.privilege_name) AS was_effective
FROM (VALUES
  ('anon', 'public.chats'),
  ('authenticated', 'public.chats'),
  ('service_role', 'public.chats'),
  ('postgres', 'public.chats'),
  ('anon', 'public.messages'),
  ('authenticated', 'public.messages'),
  ('service_role', 'public.messages'),
  ('postgres', 'public.messages')
) AS roles(role_name, table_name)
CROSS JOIN (VALUES
  ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
  ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')
) AS p(privilege_name);

CREATE TEMP TABLE _h2h2d_relation_state_before ON COMMIT DROP AS
SELECT c.relname, c.relowner, c.relkind, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages');

CREATE TEMP TABLE _h2h2d_policies_before ON COMMIT DROP AS
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('chats', 'messages');

CREATE TEMP TABLE _h2h2d_triggers_before ON COMMIT DROP AS
SELECT
  c.relname,
  t.tgname,
  t.tgfoid,
  t.tgtype,
  t.tgenabled,
  t.tgisinternal,
  pg_get_triggerdef(t.oid, true) AS definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages');

CREATE TEMP TABLE _h2h2d_constraints_before ON COMMIT DROP AS
SELECT
  c.relname,
  con.conname,
  con.contype,
  con.convalidated,
  con.condeferrable,
  con.condeferred,
  pg_get_constraintdef(con.oid, true) AS definition
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages');

CREATE TEMP TABLE _h2h2d_routines_before ON COMMIT DROP AS
SELECT
  n.nspname,
  p.oid,
  p.prokind,
  p.proname,
  pg_get_userbyid(p.proowner) AS owner_name,
  p.prosecdef,
  p.proconfig,
  p.proacl::text AS routine_acl,
  pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'p0c83_private')
  AND p.prokind IN ('f', 'p');

CREATE TEMP TABLE _h2h2d_row_counts_before ON COMMIT DROP AS
SELECT 'chats'::text AS table_name, count(*)::bigint AS row_count FROM public.chats
UNION ALL
SELECT 'messages'::text, count(*)::bigint FROM public.messages;

-- Deliberately revoke only these three table privileges. No CASCADE is used;
-- PostgreSQL's default RESTRICT behavior causes the transaction to fail if
-- downstream grants depend on these privileges.
REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.chats, public.messages
FROM anon, authenticated;

DO $h2h2d_postcheck$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('anon', 'public.chats'),
      ('authenticated', 'public.chats'),
      ('anon', 'public.messages'),
      ('authenticated', 'public.messages')
    ) AS roles(role_name, table_name)
    CROSS JOIN (VALUES ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS p(privilege_name)
    WHERE has_table_privilege(roles.role_name, roles.table_name, p.privilege_name)
  ) THEN
    RAISE EXCEPTION
      'H2-H2D postcheck failed: a dangerous privilege remains effective for anon/authenticated';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES ('anon', 'public.chats'), ('authenticated', 'public.chats'),
                 ('anon', 'public.messages'), ('authenticated', 'public.messages'))
      AS roles(role_name, table_name)
    WHERE has_any_column_privilege(roles.role_name, roles.table_name, 'REFERENCES')
  ) THEN
    RAISE EXCEPTION
      'H2-H2D postcheck failed: REFERENCES remains effective at column scope';
  END IF;

  -- Exact table ACL comparison: only the approved client ACL entries may be
  -- absent. All postgres/service_role grants and all other ACL entries remain.
  IF EXISTS (
    SELECT 1
    FROM (
      (
        SELECT relname, grantor, grantee, privilege_type, is_grantable
        FROM _h2h2d_table_acl_before
        WHERE NOT (
          grantee IN (to_regrole('anon')::oid, to_regrole('authenticated')::oid)
          AND privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
        )
        EXCEPT ALL
        SELECT c.relname, a.grantor, a.grantee, a.privilege_type, a.is_grantable
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
        WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
      )
      UNION ALL
      (
        SELECT c.relname, a.grantor, a.grantee, a.privilege_type, a.is_grantable
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
        WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
        EXCEPT ALL
        SELECT relname, grantor, grantee, privilege_type, is_grantable
        FROM _h2h2d_table_acl_before
        WHERE NOT (
          grantee IN (to_regrole('anon')::oid, to_regrole('authenticated')::oid)
          AND privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER')
        )
      )
    ) acl_diff
  ) THEN
    RAISE EXCEPTION
      'H2-H2D postcheck failed: table ACL drift beyond the 12 approved revocations';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      (
        SELECT relname, attname, grantor, grantee, privilege_type, is_grantable
        FROM _h2h2d_column_acl_before
        EXCEPT ALL
        SELECT c.relname, col.attname, a.grantor, a.grantee, a.privilege_type, a.is_grantable
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute col ON col.attrelid = c.oid AND col.attnum > 0 AND NOT col.attisdropped
        CROSS JOIN LATERAL aclexplode(col.attacl) a
        WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
      )
      UNION ALL
      (
        SELECT c.relname, col.attname, a.grantor, a.grantee, a.privilege_type, a.is_grantable
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute col ON col.attrelid = c.oid AND col.attnum > 0 AND NOT col.attisdropped
        CROSS JOIN LATERAL aclexplode(col.attacl) a
        WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
        EXCEPT ALL
        SELECT relname, attname, grantor, grantee, privilege_type, is_grantable
        FROM _h2h2d_column_acl_before
      )
    ) column_acl_diff
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: a column ACL changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM _h2h2d_privileges_before b
    WHERE (
      b.role_name IN ('postgres', 'service_role')
      OR b.privilege_name IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
    )
    AND b.was_effective IS DISTINCT FROM has_table_privilege(
      b.role_name, b.table_name, b.privilege_name
    )
  ) THEN
    RAISE EXCEPTION
      'H2-H2D postcheck failed: postgres/service_role or client DML effective privileges changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM _h2h2d_relation_state_before b
    FULL JOIN (
      SELECT c.relname, c.relowner, c.relkind, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
    ) a USING (relname)
    WHERE b.relname IS NULL OR a.relname IS NULL
       OR (b.relowner, b.relkind, b.relrowsecurity, b.relforcerowsecurity)
          IS DISTINCT FROM
          (a.relowner, a.relkind, a.relrowsecurity, a.relforcerowsecurity)
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: owner or RLS table state changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      (SELECT * FROM _h2h2d_policies_before
       EXCEPT ALL
       SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
       FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('chats', 'messages'))
      UNION ALL
      (SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
       FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('chats', 'messages')
       EXCEPT ALL
       SELECT * FROM _h2h2d_policies_before)
    ) policy_diff
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: a policy changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      (SELECT * FROM _h2h2d_triggers_before
       EXCEPT ALL
       SELECT c.relname, t.tgname, t.tgfoid, t.tgtype, t.tgenabled, t.tgisinternal,
              pg_get_triggerdef(t.oid, true)
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages'))
      UNION ALL
      (SELECT c.relname, t.tgname, t.tgfoid, t.tgtype, t.tgenabled, t.tgisinternal,
              pg_get_triggerdef(t.oid, true)
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
       EXCEPT ALL
       SELECT * FROM _h2h2d_triggers_before)
    ) trigger_diff
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: a trigger changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      (SELECT * FROM _h2h2d_constraints_before
       EXCEPT ALL
       SELECT c.relname, con.conname, con.contype, con.convalidated,
              con.condeferrable, con.condeferred, pg_get_constraintdef(con.oid, true)
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages'))
      UNION ALL
      (SELECT c.relname, con.conname, con.contype, con.convalidated,
              con.condeferrable, con.condeferred, pg_get_constraintdef(con.oid, true)
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('chats', 'messages')
       EXCEPT ALL
       SELECT * FROM _h2h2d_constraints_before)
    ) constraint_diff
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: a constraint changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      (SELECT * FROM _h2h2d_routines_before
       EXCEPT ALL
       SELECT n.nspname, p.oid, p.prokind, p.proname,
              pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
              p.proacl::text, pg_get_function_identity_arguments(p.oid),
              pg_get_functiondef(p.oid)
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname IN ('public', 'p0c83_private') AND p.prokind IN ('f', 'p'))
      UNION ALL
      (SELECT n.nspname, p.oid, p.prokind, p.proname,
              pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
              p.proacl::text, pg_get_function_identity_arguments(p.oid),
              pg_get_functiondef(p.oid)
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname IN ('public', 'p0c83_private') AND p.prokind IN ('f', 'p')
       EXCEPT ALL
       SELECT * FROM _h2h2d_routines_before)
    ) routine_diff
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: an RPC or routine changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM _h2h2d_row_counts_before b
    FULL JOIN (
      SELECT 'chats'::text AS table_name, count(*)::bigint AS row_count FROM public.chats
      UNION ALL
      SELECT 'messages'::text, count(*)::bigint FROM public.messages
    ) a USING (table_name)
    WHERE b.table_name IS NULL OR a.table_name IS NULL OR b.row_count <> a.row_count
  ) THEN
    RAISE EXCEPTION 'H2-H2D postcheck failed: a row count changed';
  END IF;
END
$h2h2d_postcheck$;

COMMIT;
