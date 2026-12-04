-- Sharing: who can see each list, titles a person keeps to themselves, and a diary with one row per viewing.
alter table user_list add column visibility text not null default 'private' check (visibility in ('private', 'followers', 'public'));
alter table user_title add column private boolean not null default false;

create table watch_entry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_user on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id int not null,
  episode_id int,               -- gets its foreign key when episodes arrive
  finished_at timestamptz,      -- empty when the date is not known (imports, bulk marking)
  private boolean not null default false,
  created_at timestamptz not null default now()
);
create index watch_entry_recent on watch_entry (user_id, finished_at desc);
create index watch_entry_title on watch_entry (user_id, media_type, tmdb_id);

insert into watch_entry (user_id, media_type, tmdb_id, finished_at)
  select user_id, media_type, tmdb_id, watched_at from user_title where watched and media_type = 'movie';

-- As in V7: nothing here is for Supabase's public REST API.
alter table watch_entry enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on watch_entry from anon, authenticated;
  end if;
end $$;
