-- Ids of deleted accounts. A login token stays valid for up to an hour after its account is deleted; this stops it bringing the account back.
create table deleted_account (
  id uuid primary key,
  deleted_at timestamptz not null default now()
);

-- As in V7: nothing here is for Supabase's public REST API.
alter table deleted_account enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on deleted_account from anon, authenticated;
  end if;
end $$;
