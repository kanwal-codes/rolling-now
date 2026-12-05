-- Daily counts behind the chat's limits, shared by every instance of the api. key: "all", "search", "user:<id>" or "visitor:<scrambled address>".
create table chat_usage (
  day date not null,
  key text not null,
  n int not null,
  primary key (day, key)
);

-- As in V7: nothing here is for Supabase's public REST API.
alter table chat_usage enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on chat_usage from anon, authenticated;
  end if;
end $$;
