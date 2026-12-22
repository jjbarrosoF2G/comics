-- Pulp Reader: the best plan wins, and the shared daily AI count only counts allowed uses (December 2026).
-- Run once in Supabase > SQL Editor, project Pulp_reader, after voice.sql, credits.sql and admin.sql, and after the server
-- version that calls pulp_ai_count() is live. Safe to run again.
-- If founders.sql, ai-limits.sql, voice.sql or admin.sql is ever run again, run this file again after it.
--
--   * Someone with two active plans (Basic for a year + Pro by the month) gets the higher one. Before, the plan that
--     lasted longest won, so that person was treated as Basic while paying for Pro.
--   * pulp_ai_take() no longer adds to the total for everyone: refused tries counted too, so one account could use up
--     the day for all. The server adds the use with pulp_ai_count() once it is allowed; people cannot call that one.

-- order of the plans; founder, standard and lifetime share the founder limits. Same order as functions/_lib/plans.js
create or replace function public.pulp_plan_rank(p_plan text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_plan when 'pro' then 4 when 'plus' then 2 when 'basic' then 1 when 'free' then 0 else 3 end;
$$;
revoke all on function public.pulp_plan_rank(text) from public, anon, authenticated;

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
    order by pulp_plan_rank(plan) desc, expires_at desc nulls first limit 1;
  if not found then
    return json_build_object('plan', 'free', 'until', null, 'since', null);
  end if;
  return json_build_object('plan', r.plan, 'until', r.expires_at, 'since', r.created_at);
end;
$$;
revoke all on function public.pulp_plan() from public, anon;
grant execute on function public.pulp_plan() to authenticated;

-- counts one try of p_kind for the signed-in person and answers their numbers. "total" = today's allowed uses by
-- everyone, plus this one; the server refuses when it passes AI_GLOBAL_DAILY.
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
  in_month integer;
  in_total integer;
  pl text;
  joined timestamptz;
begin
  if u is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_kind not in ('identify', 'translate', 'explain', 'card', 'voice') then
    raise exception 'unknown kind %', p_kind;
  end if;
  insert into pulp_ai_usage (user_id, day, kind, n) values (u, d, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n into mine;
  select n into everyone from pulp_ai_usage
    where user_id = '00000000-0000-0000-0000-000000000000' and day = d and kind = 'all';
  select coalesce(sum(n), 0) into in_month from pulp_ai_usage
    where user_id = u and kind = p_kind and day >= date_trunc('month', d)::date;
  select coalesce(sum(n), 0) into in_total from pulp_ai_usage
    where user_id = u and kind = p_kind;
  select plan into pl from pulp_entitlements
    where user_id = u and not revoked and (expires_at is null or expires_at > now())
    order by pulp_plan_rank(plan) desc, expires_at desc nulls first limit 1;
  select created_at into joined from auth.users where id = u;
  return json_build_object('used', mine, 'month', in_month, 'ever', in_total, 'total', coalesce(everyone, 0) + 1,
                           'plan', coalesce(pl, 'free'), 'joined', joined);
end;
$$;
revoke all on function public.pulp_ai_take(text) from public, anon;
grant execute on function public.pulp_ai_take(text) to authenticated;

-- one allowed AI use, for the total of the day. Only the server (secret key) may call it.
create or replace function public.pulp_ai_count()
returns integer
language sql
security definer
set search_path = public
as $$
  insert into pulp_ai_usage (user_id, day, kind, n)
    values ('00000000-0000-0000-0000-000000000000', (now() at time zone 'utc')::date, 'all', 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n;
$$;
revoke all on function public.pulp_ai_count() from public, anon, authenticated;
grant execute on function public.pulp_ai_count() to service_role;

-- the admin panel shows the same plan the person gets
create or replace function public.pulp_admin_current(p_user uuid, p_email text)
returns public.pulp_entitlements
language sql
stable
security definer
set search_path = public
as $$
  select e.* from pulp_entitlements e
  where (e.user_id = p_user or (e.user_id is null and lower(e.email) = lower(p_email)))
    and not e.revoked and (e.expires_at is null or e.expires_at > now())
  order by pulp_plan_rank(e.plan) desc, e.expires_at desc nulls first
  limit 1;
$$;
revoke all on function public.pulp_admin_current(uuid, text) from public, anon, authenticated;
grant execute on function public.pulp_admin_current(uuid, text) to service_role;

select 'Listo: plan-rank.sql' as resultado;
