-- What a person tells us outright (genres to avoid or love, earliest era, countries, favourite people, rating and length caps), as opposed to taste we learn.
alter table app_user add column preferences jsonb not null default '{}';
