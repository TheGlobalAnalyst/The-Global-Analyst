-- The Global Analyst: clean publication schema (10 Dec 2026).
-- One table of editions, one table of articles. The website reads only
-- published articles through the anon role; all writes go through the
-- tga-publish Edge Function with the service role.

create table public.editions (
  edition_date date primary key,
  product text not null default 'The Sahel Brief',
  window_start timestamptz,
  window_end timestamptz,
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  published_at timestamptz,
  newsletter_sent_at timestamptz,
  newsletter_provider_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.articles (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{2,120}$'),
  edition_date date references public.editions(edition_date) on delete restrict,
  placement text check (placement in ('lead','top','more','also')),
  genre text not null default 'news' check (genre in ('news','analysis','feature','background')),
  editorial_order integer not null default 0,
  headline text not null check (length(trim(headline)) > 0),
  teaser text not null default '',
  body_markdown text not null check (length(trim(body_markdown)) > 0),
  geography_label text,
  editorial_topic_label text,
  author_role_slug text not null,
  author_role text not null,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  listed boolean not null default true,
  published_at timestamptz,
  origin text not null default 'claude' check (origin in ('claude','hyperagent','legacy','python','v2','v0')),
  ai_disclosure text not null default 'Produced by The Global Analyst’s AI-powered newsroom.',
  verification_state text not null default 'source_reviewed',
  legacy jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index articles_published_idx on public.articles (published_at desc, editorial_order) where status = 'published';
create index articles_edition_idx on public.articles (edition_date, editorial_order);

alter table public.editions enable row level security;
alter table public.articles enable row level security;

-- Readers see published, listed or unlisted, articles only. No anon writes.
create policy "public reads published articles" on public.articles
  for select to anon, authenticated using (status = 'published');

revoke all on public.editions from anon, authenticated;
revoke insert, update, delete on public.articles from anon, authenticated;
grant select on public.articles to anon, authenticated;

-- Listing projection without bodies, for homepage and archive pages.
create view public.article_listings with (security_invoker = true) as
  select slug, edition_date, placement, genre, editorial_order, headline, teaser,
         geography_label, editorial_topic_label, author_role_slug, author_role,
         listed, published_at, origin, verification_state, legacy,
         coalesce(array_length(regexp_split_to_array(trim(body_markdown), '\s+'), 1), 0) as body_words
  from public.articles where status = 'published';
grant select on public.article_listings to anon, authenticated;

-- Operation log for the publishing service: every call, its input hash and outcome.
create table public.publish_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  edition_date date,
  input_sha256 text,
  outcome jsonb
);
alter table public.publish_log enable row level security;
revoke all on public.publish_log from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.editions, public.articles, public.publish_log to service_role;
grant select on public.article_listings to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create trigger editions_touch before update on public.editions
  for each row execute function public.touch_updated_at();
create trigger articles_touch before update on public.articles
  for each row execute function public.touch_updated_at();
