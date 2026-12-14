-- Pulp Reader: AI limits per plan (December 2026). Run once in Supabase > SQL Editor, after founders.sql.
-- Replaces pulp_ai_take so the AI server can apply:
--   * daily AND monthly limits for paid plans,
--   * no AI for Basic,
--   * a small total for free accounts, only during the first days of the account (the trial),
--   * a separate counter for the issue card ("card"), the most expensive AI use.
-- The limits themselves live in functions/_lib/limits.js (and Cloudflare variables); this only counts.
-- Safe to run again.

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
  if p_kind not in ('identify', 'translate', 'explain', 'card') then
    raise exception 'unknown kind %', p_kind;
  end if;
  insert into pulp_ai_usage (user_id, day, kind, n) values (u, d, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n into mine;
  insert into pulp_ai_usage (user_id, day, kind, n) values ('00000000-0000-0000-0000-000000000000', d, 'all', 1)
    on conflict (user_id, day, kind) do update set n = pulp_ai_usage.n + 1
    returning n into everyone;
  select coalesce(sum(n), 0) into in_month from pulp_ai_usage
    where user_id = u and kind = p_kind and day >= date_trunc('month', d)::date;
  select coalesce(sum(n), 0) into in_total from pulp_ai_usage
    where user_id = u and kind = p_kind;
  select plan into pl from pulp_entitlements
    where user_id = u and not revoked and (expires_at is null or expires_at > now())
    order by expires_at desc nulls first limit 1;
  select created_at into joined from auth.users where id = u;
  return json_build_object('used', mine, 'month', in_month, 'ever', in_total, 'total', everyone,
                           'plan', coalesce(pl, 'free'), 'joined', joined);
end;
$$;
revoke all on function public.pulp_ai_take(text) from public, anon;
grant execute on function public.pulp_ai_take(text) to authenticated;
