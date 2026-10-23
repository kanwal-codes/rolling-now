-- Logo for the film header, production countries for the detail page.
alter table movie add column logo_path text;
alter table movie add column countries text[] not null default '{}';

-- Release dates are queried by region and date, so they get a table instead of jsonb.
alter table movie drop column release_dates;
create table movie_release (
  movie_id int not null references movie on delete cascade,
  region text not null,
  type smallint not null,                      -- TMDb: 1 premiere, 2 limited theatrical, 3 theatrical, 4 digital, 5 physical, 6 tv
  release_date date not null,
  primary key (movie_id, region, type, release_date)
);
create index movie_release_region_date on movie_release (region, release_date);
