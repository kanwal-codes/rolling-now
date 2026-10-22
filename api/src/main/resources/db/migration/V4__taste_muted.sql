-- Features a person has told us to ignore ("I don't actually like horror"), kept apart from what we infer so a recompute never brings them back.
alter table user_taste add column muted text[] not null default '{}';
alter table user_taste alter column profile set default '{}';
