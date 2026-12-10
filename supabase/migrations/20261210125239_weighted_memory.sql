-- Weighted newsroom memory. Weight 1-5 sets how long an item stays fully
-- present in the daily briefing (1: 14 days, 2: 30, 3: 90, 4: 365, 5: always).
-- Each new mention reinforces an item (resets its clock). Nothing is deleted:
-- faded items drop to a one-line gist and can always be recalled.
-- (tga-publish/memory.ts additionally keeps open items with a due date present
-- until two weeks after that date; memory_is_present covers the weight rule only.)
create table public.memories (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{2,120}$'),
  kind text not null check (kind in ('event','story','actor','country','calendar','thesis','idea','backlog')),
  title text not null check (length(trim(title)) > 0),
  gist text not null check (length(trim(gist)) > 0),
  detail text,
  countries text[] not null default '{}',
  weight smallint not null check (weight between 1 and 5),
  event_date date,
  due_date date,
  first_seen date not null default current_date,
  last_reinforced date not null default current_date,
  status text not null default 'open' check (status in ('open','closed','retired')),
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  related text[] not null default '{}',
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.memory_retention_days(w smallint) returns integer
language sql immutable set search_path = '' as $$
  select case w when 1 then 14 when 2 then 30 when 3 then 90 when 4 then 365 else null end
$$;

create or replace function public.memory_is_present(w smallint, reinforced date, on_date date) returns boolean
language sql immutable set search_path = '' as $$
  select w = 5 or reinforced >= on_date - public.memory_retention_days(w)
$$;

create index memories_kind_idx on public.memories (kind, status);
create index memories_weight_idx on public.memories (weight desc, last_reinforced desc);
create index memories_due_idx on public.memories (due_date) where status = 'open';
create index memories_countries_idx on public.memories using gin (countries);

alter table public.memories enable row level security;
revoke all on public.memories from anon, authenticated;
grant select, insert, update, delete on public.memories to service_role;

create trigger memories_touch before update on public.memories
  for each row execute function public.touch_updated_at();
