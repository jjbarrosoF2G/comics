-- Pulp Reader payments: who has a paid plan (run once in Supabase > SQL Editor, project Pulp_reader,
-- after supabase/ai-usage.sql). Safe to run again.
--
-- The payment webhook (functions/api/paddle.js) writes one row per payment with the Supabase secret key.
-- Nobody reads or writes this table from the app directly: the app asks pulp_plan(), which only answers
-- about the signed-in person. A purchase made with an email before that person signs in is linked to
-- their account the first time they sign in with the same email.
create table if not exists public.pulp_entitlements (
  id bigint generated always as identity primary key,
  ref text not null unique,              -- payment id from the payment provider (e.g. Paddle txn_...)
  email text not null,
  user_id uuid references auth.users (id) on delete set null,
  plan text not null default 'founder',  -- founder | standard | pro | lifetime (anything but free counts as paid)
  source text not null default 'paddle',
  expires_at timestamptz,                -- null = never (one-time purchase)
  revoked boolean not null default false,-- refund or chargeback
  created_at timestamptz not null default now()
);
create index if not exists pulp_entitlements_email on public.pulp_entitlements (lower(email));
create index if not exists pulp_entitlements_user on public.pulp_entitlements (user_id);
alter table public.pulp_entitlements enable row level security;
-- no policies on purpose: only the secret key (webhook) and the functions below touch it
-- new tables in this project are not exposed to the API keys by default: let the secret key (service_role) write it
grant select, insert, update on public.pulp_entitlements to service_role;

-- the signed-in person's plan: {"plan": "founder"|"free", "until": timestamp or null, "since": timestamp or null}
create or replace function public.pulp_plan()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
  m text := lower(coalesce(auth.jwt() ->> 'email', ''));
  r record;
begin
  if u is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if m <> '' then
    update pulp_entitlements set user_id = u where user_id is null and lower(email) = m;
  end if;
  select plan, expires_at, created_at into r from pulp_entitlements
    where user_id = u and not revoked and (expires_at is null or expires_at > now())
    order by expires_at desc nulls first limit 1;
  if not found then
    return json_build_object('plan', 'free', 'until', null, 'since', null);
  end if;
  return json_build_object('plan', r.plan, 'until', r.expires_at, 'since', r.created_at);
end;
$$;
revoke all on function public.pulp_plan() from public, anon;
grant execute on function public.pulp_plan() to authenticated;

-- same daily counter as ai-usage.sql, now also answering the person's plan so the AI server
-- can give paid plans higher limits ({"used", "total", "plan"})
create or replace function public.pulp_ai_take(p_kind text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
  d date := (now() at time zone 'utc')::date;
  mine integer;
  everyone integer;
  pl text;
begin
  if u is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_kind not in ('identify', 'translate', 'explain') then
    raise exception 'unknown kind %', p_kind;
  end if;
  insert into pulp_ai_usage (user_id, day, kind, n) values (u, d, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n into mine;
  insert into pulp_ai_usage (user_id, day, kind, n) values ('00000000-0000-0000-0000-000000000000', d, 'all', 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n into everyone;
  select plan into pl from pulp_entitlements
    where user_id = u and not revoked and (expires_at is null or expires_at > now())
    order by expires_at desc nulls first limit 1;
  return json_build_object('used', mine, 'total', everyone, 'plan', coalesce(pl, 'free'));
end;
$$;
revoke all on function public.pulp_ai_take(text) from public, anon;
grant execute on function public.pulp_ai_take(text) to authenticated;

-- Easier: pulpreader.com/admin > Usuarios y planes > Dar cortesía (supabase/admin.sql).
-- To give someone the founder plan by hand (a gift, a tester, yourself), replace the email and run:
-- insert into public.pulp_entitlements (ref, email, plan, source) values ('manual-1', 'person@example.com', 'founder', 'manual');
