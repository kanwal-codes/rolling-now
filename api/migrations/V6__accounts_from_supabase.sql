-- Sign-in is Supabase Auth now: it owns emails and passwords, and a person's id here is their Supabase user id. Nothing in this table is a credential any more.
alter table app_user drop column password_hash;
