-- A film's trailer (a YouTube key), fetched from TMDB the first time the film is opened.
alter table movie add column trailer_key text;
alter table movie add column trailer_synced_at timestamptz;

-- When a film was marked watched, so the history can be shown by date. Films watched before this existed take the last time they were touched.
alter table user_title add column watched_at timestamptz;
update user_title set watched_at = updated_at where watched;

-- A list opens at /list/<token> for anyone with the link once its owner turns sharing on.
alter table user_list add column share_token text unique;
