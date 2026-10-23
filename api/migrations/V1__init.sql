create extension if not exists vector;
create extension if not exists pg_trgm;

create table movie (
  id int primary key,                          -- TMDb id
  title text not null,
  original_title text,
  overview text,
  tagline text,
  release_date date,
  runtime int,
  original_language text not null,             -- 'hi' | 'en'
  popularity real,
  vote_average real,
  vote_count int,
  poster_path text,
  backdrop_path text,
  genres text[] not null default '{}',
  keywords text[] not null default '{}',
  certifications jsonb not null default '{}',  -- {"IN":"UA","US":"PG-13","CA":"PG"}
  release_dates jsonb not null default '{}',   -- per region: [{"type":3,"date":"2026-11-02"}]; feeds New / Coming soon
  synced_at timestamptz not null default now()
);
create index movie_title_trgm on movie using gin (title gin_trgm_ops);
create index movie_lang_release on movie (original_language, release_date desc);

create table person (
  id int primary key,
  name text not null,
  profile_path text,
  biography text,
  birthday date,
  place_of_birth text,
  known_for text,
  detail_synced_at timestamptz                 -- biography and friends are fetched on demand
);
create index person_name_trgm on person using gin (name gin_trgm_ops);

create table movie_person (
  movie_id int not null references movie on delete cascade,
  person_id int not null references person,
  role text not null check (role in ('cast', 'director')),
  character text,
  billing smallint,                            -- top 10 cast only; all directors
  primary key (movie_id, person_id, role)
);
create index movie_person_person on movie_person (person_id);

create table provider (
  id int primary key,                          -- TMDb provider id
  name text not null,
  logo_path text
);
create table provider_region (
  provider_id int not null references provider on delete cascade,
  region text not null,
  display_priority int,
  primary key (provider_id, region)
);
create table movie_provider (
  movie_id int not null references movie on delete cascade,
  region text not null,
  provider_id int not null references provider,
  kind text not null check (kind in ('flatrate', 'free', 'ads', 'rent', 'buy')),
  synced_at timestamptz not null default now(),
  primary key (movie_id, region, provider_id, kind)
);
create index movie_provider_lookup on movie_provider (region, provider_id, kind);

create table movie_tag (                       -- our enrichment layer; null field = unknown
  movie_id int primary key references movie on delete cascade,
  moods text[],
  energy smallint,
  emotional_intensity smallint,
  pacing text,
  romance_level smallint,
  humor text[],
  suspense smallint,
  ending text,
  contexts text[],
  summary text,                                -- 1-sentence vibe, used in the embedding input
  confidence real not null,                    -- 0..1 overall
  source text not null,                        -- 'llm' | 'human'
  model text,
  prompt_version text,
  reviewed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table movie_embedding (
  movie_id int primary key references movie on delete cascade,
  embedding vector(1536) not null,
  input_hash text not null                     -- re-embed only when the input changes
);
create index movie_embedding_hnsw on movie_embedding using hnsw (embedding vector_cosine_ops);

create table app_user (
  id uuid primary key default gen_random_uuid(),
  clerk_id text unique not null,
  languages text[] not null default '{}',      -- from onboarding
  created_at timestamptz not null default now()
);

create table interaction (
  id bigserial primary key,
  user_id uuid not null references app_user on delete cascade,
  movie_id int not null references movie,
  type text not null,
  value smallint,                              -- rating 1..5 only
  source text not null,                        -- 'chat' | 'feed' | 'detail' | 'onboarding'
  created_at timestamptz not null default now()
);
create index interaction_user_time on interaction (user_id, created_at desc);

create table user_taste (
  user_id uuid primary key references app_user on delete cascade,
  profile jsonb not null,
  taste_vector vector(1536),
  n_events int not null default 0,
  updated_at timestamptz not null default now()
);

create table chat_log (                        -- eval and debugging; purge rows older than 30 days
  id bigserial primary key,
  user_id uuid references app_user on delete set null,
  message text not null,
  criteria jsonb not null,
  result_ids int[] not null,
  created_at timestamptz not null default now()
);
