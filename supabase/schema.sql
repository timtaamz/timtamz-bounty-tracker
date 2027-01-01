-- Timtamz Bounty Tracker — Supabase schema (NOT CONNECTED YET)
-- Status: prepared only. No Supabase project is linked to this website,
-- no account has been created. The shipped login is OAuth + KV (see
-- docs/AUTH-KV-MIGRATION.md). Run this file only inside the owner's own Supabase
-- project after following docs/SUPABASE-SETUP.md.
--
-- Security model: every row belongs to one auth.users.id. Row Level
-- Security is enabled before any grant, anonymous access is revoked, and
-- authenticated users can only touch rows where auth.uid() = user_id.

create extension if not exists pgcrypto;

create table if not exists public.user_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_slug text not null check (program_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  note text not null default '' check (char_length(note) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, program_slug)
);

create table if not exists public.user_program_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_slug text not null check (program_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status text not null default 'not-seen' check (
    status in ('not-seen', 'researching', 'working', 'reported', 'paid', 'skipped')
  ),
  saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, program_slug)
);

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_slug text not null check (program_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null default '' check (char_length(title) <= 300),
  severity text check (severity in ('critical', 'high', 'medium', 'low', 'info')),
  target_url text check (target_url is null or char_length(target_url) <= 2000),
  vulnerability_type text check (vulnerability_type is null or char_length(vulnerability_type) <= 200),
  summary text not null default '' check (char_length(summary) <= 20000),
  reproduction_steps text not null default '' check (char_length(reproduction_steps) <= 50000),
  impact text not null default '' check (char_length(impact) <= 20000),
  remediation text not null default '' check (char_length(remediation) <= 20000),
  state text not null default 'draft' check (
    state in ('draft', 'submitted', 'triaged', 'accepted', 'paid', 'rejected', 'duplicate')
  ),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_notes_user_updated_idx
  on public.user_notes (user_id, updated_at desc);
create index if not exists user_program_states_user_updated_idx
  on public.user_program_states (user_id, updated_at desc);
create index if not exists user_reports_user_updated_idx
  on public.user_reports (user_id, updated_at desc);
create index if not exists user_reports_user_program_idx
  on public.user_reports (user_id, program_slug);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_notes_set_updated_at on public.user_notes;
create trigger user_notes_set_updated_at
  before update on public.user_notes
  for each row execute function public.set_updated_at();

drop trigger if exists user_program_states_set_updated_at on public.user_program_states;
create trigger user_program_states_set_updated_at
  before update on public.user_program_states
  for each row execute function public.set_updated_at();

drop trigger if exists user_reports_set_updated_at on public.user_reports;
create trigger user_reports_set_updated_at
  before update on public.user_reports
  for each row execute function public.set_updated_at();

alter table public.user_notes enable row level security;
alter table public.user_program_states enable row level security;
alter table public.user_reports enable row level security;

revoke all on public.user_notes from anon;
revoke all on public.user_program_states from anon;
revoke all on public.user_reports from anon;

grant select, insert, update, delete on public.user_notes to authenticated;
grant select, insert, update, delete on public.user_program_states to authenticated;
grant select, insert, update, delete on public.user_reports to authenticated;

-- One policy set per table: owner-only read/write, ownership cannot be
-- reassigned because WITH CHECK re-tests auth.uid() = user_id on writes.
drop policy if exists "own notes" on public.user_notes;
create policy "own notes" on public.user_notes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own program states" on public.user_program_states;
create policy "own program states" on public.user_program_states
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own reports" on public.user_reports;
create policy "own reports" on public.user_reports
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
