-- Watching: the states between "saved" (planned) and "watched" (finished). "Watching now" runs out on its own; the state stays until the person answers.
alter table user_title add column status text check (status in ('watching', 'paused', 'dropped'));
alter table user_title add column status_at timestamptz;
alter table user_title add column status_expires_at timestamptz;
create index user_title_watching on user_title (status_expires_at) where status = 'watching';
