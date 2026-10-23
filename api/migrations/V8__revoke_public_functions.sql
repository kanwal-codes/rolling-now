-- Functions are executable by PUBLIC by default, so revoking from anon alone (V7) was not enough. Nothing in this schema is meant to be called through
-- Supabase's public REST API. Skipped on plain Postgres, where those roles do not exist.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on all functions in schema public from public, anon, authenticated;
    alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
  end if;
end $$;
