-- On Supabase every table in "public" is also served by its automatic REST API to anyone holding the public key. None of ours should be: only the api reads
-- and writes this database, as an owner role that bypasses row level security. So switch RLS on everywhere with no policies, and take the API roles' access away.
-- Skipped on plain Postgres, where those roles do not exist.
do $$
declare t text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    -- (not Flyway's own history table: Flyway holds it open while it runs this very migration, so locking it here would wait forever)
    for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'flyway_schema_history' loop
      execute format('alter table public.%I enable row level security', t);
    end loop;
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke all on all functions in schema public from anon, authenticated;
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
    alter default privileges in schema public revoke all on functions from anon, authenticated;
  end if;
end $$;
