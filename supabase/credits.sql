-- Pulp Reader: AI credits (December 2026). Run once in Supabase > SQL Editor, after voice.sql. Safe to run again.
-- One balance for the AI uses that cost money (Joaquin 2026-12-19): a translated page, a page read aloud with the Pulp
-- voices and an issue card spend credits. The small AI uses (identify, explain, quotes, panels) do not.
--   * Each plan gets credits every calendar month (UTC); unused ones do not carry over. The trial gets a few in total.
--   * Credit packs bought in Paddle (one-time) never expire (credits-forever.sql changed the packs
--     already sold) and are used after the plan's credits.
-- How many credits each plan gets and what each use costs lives in functions/_lib/credits.js (and Cloudflare /
-- the admin panel); this only keeps the counts. Until this file is run, the server keeps the old per-feature limits.

-- credits used in each period: 'YYYY-MM' for the plan's monthly credits, 'trial' for the free trial's
create table if not exists public.pulp_credit_use (
  user_id uuid not null references auth.users (id) on delete cascade,
  period text not null,
  used integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, period)
);

-- credit packs: one row per Paddle payment (ref = Paddle transaction id) or a gift (ref 'gift-...')
create table if not exists public.pulp_credit_packs (
  ref text primary key,
  user_id uuid references auth.users (id) on delete set null,
  email text,
  credits integer not null check (credits > 0),
  used integer not null default 0,
  source text not null default 'paddle',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default 'infinity',
  revoked boolean not null default false
);
create index if not exists pulp_credit_packs_user on public.pulp_credit_packs (user_id);
create index if not exists pulp_credit_packs_email on public.pulp_credit_packs (lower(email));

alter table public.pulp_credit_use enable row level security;
alter table public.pulp_credit_packs enable row level security;
drop policy if exists "own credit use" on public.pulp_credit_use;
create policy "own credit use" on public.pulp_credit_use for select to authenticated using (user_id = auth.uid());
drop policy if exists "own credit packs" on public.pulp_credit_packs;
create policy "own credit packs" on public.pulp_credit_packs for select to authenticated
  using (user_id = auth.uid() or (user_id is null and lower(email) = lower(auth.jwt() ->> 'email')));
grant select on public.pulp_credit_use, public.pulp_credit_packs to authenticated;
-- the server (Paddle webhook, AI server) writes with the secret key; new tables here are not open to it by default
grant select, insert, update, delete on public.pulp_credit_use, public.pulp_credit_packs to service_role;

-- packs that still have credits for this person (bought signed in, or bought with their email)
create or replace function public.pulp_credit_packs_left(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(greatest(p.credits - p.used, 0)), 0)::integer
  from pulp_credit_packs p
  where not p.revoked and p.expires_at > now()
    and (p.user_id = p_user or (p.user_id is null and lower(p.email) = (select lower(email) from auth.users where id = p_user)));
$$;

-- spend p_cost credits: from the period's allowance (p_allow) when it fits, else all from one pack (the
-- oldest). Answers { ok, from: 'plan'|'pack', pack, left (plan credits left), packs (pack credits left) }.
create or replace function public.pulp_credit_take(p_user uuid, p_cost integer, p_allow integer, p_period text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  used_now integer;
  pk text;
  em text;
begin
  if p_user is null or p_cost is null or p_cost < 0 or p_period !~ '^(trial|\d{4}-\d{2})$' then
    raise exception 'bad credit request';
  end if;
  insert into pulp_credit_use (user_id, period, used) values (p_user, p_period, 0) on conflict do nothing;
  select used into used_now from pulp_credit_use where user_id = p_user and period = p_period for update;
  if p_cost = 0 or used_now + p_cost <= coalesce(p_allow, 0) then
    update pulp_credit_use set used = used + p_cost, updated_at = now() where user_id = p_user and period = p_period;
    return json_build_object('ok', true, 'from', 'plan', 'left', greatest(coalesce(p_allow, 0) - used_now - p_cost, 0),
                             'packs', pulp_credit_packs_left(p_user));
  end if;
  select lower(email) into em from auth.users where id = p_user;
  select ref into pk from pulp_credit_packs
    where not revoked and expires_at > now() and credits - used >= p_cost
      and (user_id = p_user or (user_id is null and lower(email) = em))
    order by expires_at, created_at limit 1 for update;
  if pk is not null then
    update pulp_credit_packs set used = used + p_cost, user_id = coalesce(user_id, p_user) where ref = pk;
    return json_build_object('ok', true, 'from', 'pack', 'pack', pk, 'left', greatest(coalesce(p_allow, 0) - used_now, 0),
                             'packs', pulp_credit_packs_left(p_user));
  end if;
  return json_build_object('ok', false, 'left', greatest(coalesce(p_allow, 0) - used_now, 0), 'packs', pulp_credit_packs_left(p_user));
end;
$$;

-- give credits back when the AI failed after they were spent
create or replace function public.pulp_credit_back(p_user uuid, p_cost integer, p_period text, p_pack text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_pack is not null and p_pack <> '' then
    update pulp_credit_packs set used = greatest(used - p_cost, 0) where ref = p_pack;
  else
    update pulp_credit_use set used = greatest(used - p_cost, 0), updated_at = now() where user_id = p_user and period = p_period;
  end if;
end;
$$;

revoke all on function public.pulp_credit_packs_left(uuid) from public, anon, authenticated;
revoke all on function public.pulp_credit_take(uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.pulp_credit_back(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.pulp_credit_packs_left(uuid) to service_role;
grant execute on function public.pulp_credit_take(uuid, integer, integer, text) to service_role;
grant execute on function public.pulp_credit_back(uuid, integer, text, text) to service_role;

-- what the app shows in Tu cuenta > Plan: this person's use this month and in the trial, and their packs
create or replace function public.pulp_credits_mine()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'month', coalesce((select used from pulp_credit_use where user_id = auth.uid() and period = to_char(now() at time zone 'utc', 'YYYY-MM')), 0),
    'trial', coalesce((select used from pulp_credit_use where user_id = auth.uid() and period = 'trial'), 0),
    'packs', pulp_credit_packs_left(auth.uid()),
    'next_expiry', (select min(expires_at) from pulp_credit_packs p where not p.revoked and p.expires_at > now() and p.credits > p.used
                      and (p.user_id = auth.uid() or (p.user_id is null and lower(p.email) = lower(auth.jwt() ->> 'email')))),
    'joined', (select created_at from auth.users where id = auth.uid()));
$$;
revoke all on function public.pulp_credits_mine() from public, anon;
grant execute on function public.pulp_credits_mine() to authenticated;
