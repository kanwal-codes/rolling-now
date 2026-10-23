-- Accounts are ours: an email and a bcrypt password hash, instead of a subject handed to us by an outside sign-in provider.
alter table app_user add column email text;
alter table app_user add column password_hash text;
alter table app_user drop column clerk_id;
create unique index app_user_email on app_user (lower(email));
