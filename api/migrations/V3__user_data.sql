-- Accounts and per-user data. Titles are keyed by (media_type, tmdb_id) so series can join later without a rewrite.
alter table app_user add column display_name text;
alter table app_user add column region text not null default 'CA';
alter table app_user add column onboarded boolean not null default false;
alter table app_user add column settings jsonb not null default '{}';   -- reduce motion, autoplay, and other display choices
alter table app_user add column updated_at timestamptz not null default now();

create table user_service (
  user_id uuid not null references app_user on delete cascade,
  provider_id int not null,
  primary key (user_id, provider_id)
);

create table user_title (
  user_id uuid not null references app_user on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id int not null,
  saved boolean not null default false,
  watched boolean not null default false,
  verdict smallint check (verdict between 0 and 3),
  rating text check (rating in ('love', 'pass')),
  remind boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, media_type, tmdb_id)
);
create index user_title_recent on user_title (user_id, updated_at desc);

create table user_list (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_user on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create index user_list_user on user_list (user_id);

create table user_list_item (
  list_id uuid not null references user_list on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id int not null,
  added_at timestamptz not null default now(),
  primary key (list_id, media_type, tmdb_id)
);
