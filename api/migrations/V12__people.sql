-- People: a handle to be found by, following (with approval unless turned off), blocking and reporting.
alter table app_user add column handle text constraint app_user_handle_shape check (handle ~ '^[A-Za-z0-9_]{3,20}$');
alter table app_user add column bio text constraint app_user_bio_length check (char_length(bio) <= 160);
alter table app_user add column requires_approval boolean not null default true;
alter table app_user add column share_activity boolean not null default true;
alter table app_user add column show_watching_now boolean not null default false;
create unique index app_user_handle on app_user (lower(handle));

create table user_follow (
  follower_id uuid not null references app_user on delete cascade,
  followee_id uuid not null references app_user on delete cascade,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index user_follow_followee on user_follow (followee_id, status);

create table user_block (
  blocker_id uuid not null references app_user on delete cascade,
  blocked_id uuid not null references app_user on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_block_blocked on user_block (blocked_id);

create table report (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references app_user on delete set null,
  target_user_id uuid not null references app_user on delete cascade,
  list_id uuid references user_list on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'offensive', 'other')),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index report_reporter on report (reporter_id, created_at desc);

-- The block and follow half of the privacy rule lives here, so every query that reads another person's things asks the same question.
create function is_blocked(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from user_block where (blocker_id, blocked_id) in ((a, b), (b, a)))
$$;

create function can_view(viewer uuid, owner uuid) returns boolean language sql stable as $$
  select viewer = owner or (not is_blocked(viewer, owner) and exists (
    select 1 from app_user u where u.id = owner and (not u.requires_approval or exists (
      select 1 from user_follow where follower_id = viewer and followee_id = owner and status = 'accepted'))))
$$;

-- As in V7 and V8: nothing here is for Supabase's public REST API. Skipped on plain Postgres, where those roles do not exist.
alter table user_follow enable row level security;
alter table user_block enable row level security;
alter table report enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on user_follow, user_block, report from anon, authenticated;
    revoke execute on function is_blocked(uuid, uuid), can_view(uuid, uuid) from public, anon, authenticated;
  end if;
end $$;
