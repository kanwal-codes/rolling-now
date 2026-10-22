-- Dev-only seed: a handful of the public-domain sample films so the web app can run against the api
-- without a TMDB token. Posters live in web/public/sample (paths starting with /sample/ are passed through).
-- Apply after the api has started once (Flyway creates the tables):
--   docker compose exec -T db psql -U rollingnow -d rollingnow < api/dev/seed.sql
-- Re-running is safe.
insert into movie (id, title, overview, tagline, release_date, runtime, original_language, popularity, vote_average, vote_count, poster_path, backdrop_path, genres, certifications, countries) values
 (9001, 'The Kid', 'A tramp raises an abandoned child. Years later, the authorities try to take the boy away.', 'Served by the api', '1921-02-06', 68, 'en', 90, 8.2, 6200, '/sample/the-kid.jpg', '/sample/still-the-kid.jpg', '{Comedy,Drama,Family}', '{"CA":"G"}', '{United States}'),
 (9002, 'Sherlock Jr.', 'A projectionist who dreams of being a great detective falls asleep and steps into the film he is showing.', 'Served by the api', '1924-04-21', 45, 'en', 80, 8.1, 4100, '/sample/sherlock-jr.jpg', '/sample/still-sherlock-jr.jpg', '{Comedy,Fantasy,Romance}', '{"CA":"G"}', '{United States}'),
 (9003, 'His Girl Friday', 'A newspaper editor tries to win back his ex-wife and star reporter before she remarries.', 'Served by the api', '1940-01-11', 92, 'en', 70, 7.9, 7450, '/sample/his-girl-friday.jpg', '/sample/still-his-girl-friday.jpg', '{Comedy,Romance}', '{"CA":"G"}', '{United States}'),
 (9004, 'Metropolis', 'In a city of towers above and workers below, a rich man''s son crosses the divide.', 'Served by the api', '1927-01-10', 153, 'en', 60, 8.3, 5200, '/sample/metropolis.jpg', '/sample/still-metropolis.jpg', '{Drama,Science Fiction}', '{"CA":"PG"}', '{Germany}'),
 (9005, 'Nosferatu', 'A real-estate clerk travels to a Transylvanian castle, and a vampire follows him home.', 'Served by the api', '1922-03-04', 94, 'en', 65, 7.9, 3900, '/sample/nosferatu.jpg', '/sample/still-nosferatu.jpg', '{Horror,Fantasy}', '{"CA":"PG"}', '{Germany}'),
 (9006, 'Charade', 'A widow in Paris is hunted by men who want her husband''s hidden fortune.', 'Coming soon, illustrative date', current_date + 14, 113, 'en', 50, 7.9, 5610, '/sample/charade.jpg', null, '{Comedy,Romance,Mystery}', '{"CA":"PG"}', '{United States}')
on conflict (id) do nothing;

insert into person (id, name) values (90010, 'Charles Chaplin'), (90020, 'Buster Keaton'), (90030, 'Howard Hawks'), (90031, 'Cary Grant'), (90032, 'Rosalind Russell')
on conflict (id) do nothing;
insert into movie_person (movie_id, person_id, role, character, billing) values
 (9001, 90010, 'director', null, null), (9001, 90010, 'cast', 'The Tramp', 0),
 (9002, 90020, 'director', null, null), (9002, 90020, 'cast', 'The Projectionist', 0),
 (9003, 90030, 'director', null, null), (9003, 90031, 'cast', 'Walter Burns', 0), (9003, 90032, 'cast', 'Hildy Johnson', 1)
on conflict do nothing;

insert into provider (id, name) values (8, 'Netflix'), (9, 'Prime Video'), (230, 'Crave'), (73, 'Tubi'), (258, 'Criterion Channel')
on conflict (id) do nothing;
insert into provider_region (provider_id, region, display_priority) values (8, 'CA', 1), (9, 'CA', 2), (230, 'CA', 3), (73, 'CA', 4), (258, 'CA', 5)
on conflict do nothing;
insert into movie_provider (movie_id, region, provider_id, kind) values
 (9001, 'CA', 258, 'flatrate'), (9003, 'CA', 230, 'flatrate'), (9003, 'CA', 73, 'ads'), (9004, 'CA', 258, 'flatrate'), (9005, 'CA', 73, 'free'), (9002, 'CA', 9, 'flatrate')
on conflict do nothing;

insert into movie_release (movie_id, region, type, release_date) values
 (9006, 'CA', 3, current_date + 14), (9004, 'CA', 3, current_date - 12), (9003, 'CA', 3, current_date - 30)
on conflict do nothing;
