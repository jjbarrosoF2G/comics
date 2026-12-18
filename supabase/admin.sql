-- Pulp Reader admin panel (pulpreader.com/admin). Run once in Supabase > SQL Editor (project Pulp_reader),
-- after founders.sql, ai-limits.sql, cloud.sql, stats.sql and feedback.sql. Safe to run again.
--
-- The panel page never talks to these functions directly: it calls functions/api/admin.js, which first checks that the
-- signed-in account is in the Cloudflare secret ADMIN_EMAILS, then calls these with the Supabase secret key.
-- So every function here is for service_role only: no anon, no signed-in users.

-- a free-text note on each plan row ("courtesy for the Digging for Kryptonite podcast", "tester", ...)
alter table public.pulp_entitlements add column if not exists note text;
alter table public.pulp_entitlements add column if not exists updated_at timestamptz;

-- what the panel changed, who did it and when (never edited, only added to)
create table if not exists public.pulp_admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  who text not null,          -- the admin account's email
  action text not null,       -- grant | update | revoke | restore
  ref text,                   -- pulp_entitlements.ref it touched
  detail jsonb
);
alter table public.pulp_admin_log enable row level security;
grant select, insert on public.pulp_admin_log to service_role;
revoke all on public.pulp_admin_log from anon, authenticated;

-- the plan row that counts today for one account (same rule as pulp_plan())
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
  order by e.expires_at desc nulls first
  limit 1;
$$;

-- search accounts (and plans bought or given to an email that has not signed in yet) by email or note.
-- Empty search = the most recent accounts.
create or replace function public.pulp_admin_users(p_q text default '', p_limit int default 50)
returns json
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  q text := '%' || lower(coalesce(trim(p_q), '')) || '%';
  m date := date_trunc('month', (now() at time zone 'utc'))::date;
  res json;
begin
  with people as (
    select u.id as user_id, lower(u.email) as email, u.created_at, u.last_sign_in_at
    from auth.users u
    where lower(coalesce(u.email, '')) like q
       or exists (select 1 from pulp_entitlements e where e.user_id = u.id and lower(coalesce(e.note, '') || ' ' || e.ref) like q)
    union all
    select null, lower(e.email), min(e.created_at), null
    from pulp_entitlements e
    where e.user_id is null
      and not exists (select 1 from auth.users u where lower(u.email) = lower(e.email))
      and (lower(e.email) like q or lower(coalesce(e.note, '') || ' ' || e.ref) like q)
    group by lower(e.email)
  ), rows as (
    select p.*, c.plan, c.expires_at as until, c.source, c.ref, c.note,
           (select coalesce(sum(n), 0) from pulp_ai_usage a where a.user_id = p.user_id and a.day >= m) as ai_month,
           (select coalesce(sum(bytes), 0) from pulp_cloud_files f where f.user_id = p.user_id) as cloud_bytes,
           (select count(*) from pulp_cloud_files f where f.user_id = p.user_id) as cloud_files
    from people p
    left join lateral (select * from pulp_admin_current(p.user_id, p.email)) c on true
    order by coalesce(p.last_sign_in_at, p.created_at) desc nulls last
    limit greatest(1, least(coalesce(p_limit, 50), 500))
  )
  select coalesce(json_agg(rows), '[]'::json) into res from rows;
  return res;
end;
$$;

-- one person: the account, every plan row (bought, given, expired, revoked) and this month's AI use by kind
create or replace function public.pulp_admin_user(p_email text)
returns json
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  u record;
  m date := date_trunc('month', (now() at time zone 'utc'))::date;
begin
  select id, created_at, last_sign_in_at, email_confirmed_at into u from auth.users where lower(email) = e limit 1;
  return json_build_object(
    'email', e,
    'user_id', u.id,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'current', (select row_to_json(c) from pulp_admin_current(u.id, e) c where c.id is not null),
    'plans', coalesce((select json_agg(x order by x.created_at desc) from pulp_entitlements x
                       where lower(x.email) = e or (u.id is not null and x.user_id = u.id)), '[]'::json),
    'ai_month', coalesce((select json_object_agg(kind, n) from (select kind, sum(n) n from pulp_ai_usage
                          where user_id = u.id and day >= m group by kind) a), '{}'::json),
    'ai_total', (select coalesce(sum(n), 0) from pulp_ai_usage where user_id = u.id),
    'cloud_bytes', (select coalesce(sum(bytes), 0) from pulp_cloud_files where user_id = u.id),
    'cloud_files', (select count(*) from pulp_cloud_files where user_id = u.id),
    'log', coalesce((select json_agg(l order by l.at desc) from (select at, who, action, ref, detail from pulp_admin_log
                     where ref in (select ref from pulp_entitlements where lower(email) = e or (u.id is not null and user_id = u.id))
                     order by at desc limit 30) l), '[]'::json)
  );
end;
$$;

-- the dashboard numbers in one call. Days are Mexico City days.
-- AI by plan uses each person's plan today (a person who changed plan this month counts under the new one).
create or replace function public.pulp_admin_dashboard()
returns json
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  res json;
begin
  with cur as (
    select u.id, c.plan, c.source, c.expires_at
    from auth.users u
    left join lateral (select * from pulp_admin_current(u.id, u.email)) c on true
  ), pending as (
    -- bought or given to an email that has not signed in yet
    select distinct on (lower(e.email)) lower(e.email) as email, e.plan, e.source, e.expires_at
    from pulp_entitlements e
    where e.user_id is null and not e.revoked and (e.expires_at is null or e.expires_at > now())
      and not exists (select 1 from auth.users u where lower(u.email) = lower(e.email))
    order by lower(e.email), e.expires_at desc nulls first
  ), allplans as (
    select plan, source from cur where plan is not null
    union all select plan, source from pending
  )
  select json_build_object(
    'now', now(),
    'accounts', (select json_build_object(
        'total', count(*),
        'new_7', count(*) filter (where created_at > now() - interval '7 days'),
        'new_30', count(*) filter (where created_at > now() - interval '30 days'),
        'seen_7', count(*) filter (where last_sign_in_at > now() - interval '7 days'),
        'seen_30', count(*) filter (where last_sign_in_at > now() - interval '30 days'))
      from auth.users),
    'plans', coalesce((select json_agg(p) from (
        select plan, count(*) as total,
               count(*) filter (where source = 'paddle') as paid,
               count(*) filter (where source <> 'paddle') as given
        from allplans group by plan order by count(*) desc) p), '[]'::json),
    'pending_emails', (select count(*) from pending),
    'expiring', coalesce((select json_agg(x order by x.expires_at) from (
        select e.email, e.plan, e.source, e.expires_at, e.ref
        from pulp_entitlements e
        where not e.revoked and e.expires_at > now() and e.expires_at < now() + interval '21 days'
          and not exists (select 1 from pulp_entitlements f where lower(f.email) = lower(e.email) and not f.revoked
                          and f.id <> e.id and (f.expires_at is null or f.expires_at > e.expires_at))
        limit 30) x), '[]'::json),
    'new_accounts_daily', coalesce((select json_agg(x order by x.day) from (
        select (created_at at time zone 'America/Mexico_City')::date as day, count(*) as n
        from auth.users where created_at > now() - interval '30 days' group by 1) x), '[]'::json),
    'ai_daily', coalesce((select json_agg(x order by x.day, x.kind) from (
        select a.day, a.kind, coalesce(c.plan, 'free') as plan, sum(a.n) as n
        from pulp_ai_usage a left join cur c on c.id = a.user_id
        where a.day > (now() at time zone 'utc')::date - 30 and a.kind <> 'all'
        group by 1, 2, 3) x), '[]'::json),
    'ai_top', coalesce((select json_agg(x) from (
        select lower(u.email) as email, coalesce(c.plan, 'free') as plan,
               sum(a.n) filter (where a.kind = 'translate') as translate,
               sum(a.n) filter (where a.kind = 'card') as card,
               sum(a.n) as total
        from pulp_ai_usage a join auth.users u on u.id = a.user_id left join cur c on c.id = a.user_id
        where a.day >= date_trunc('month', (now() at time zone 'utc'))::date and a.kind <> 'all'
        group by 1, 2 order by sum(a.n) desc limit 10) x), '[]'::json),
    'cloud', (select json_build_object('people', count(distinct user_id), 'files', count(*), 'bytes', coalesce(sum(bytes), 0))
              from pulp_cloud_files),
    'cloud_top', coalesce((select json_agg(x) from (
        select lower(u.email) as email, coalesce(c.plan, 'free') as plan, count(*) as files, sum(f.bytes) as bytes
        from pulp_cloud_files f join auth.users u on u.id = f.user_id left join cur c on c.id = f.user_id
        group by 1, 2 order by sum(f.bytes) desc limit 10) x), '[]'::json),
    'funnel', (select row_to_json(f) from pulp_stats_funnel f limit 1),
    'devices_daily', coalesce((select json_agg(x order by x.day) from (
        select day, new_people, active_people, people_reading, comics_opened, trials_ended, opened_checkout, payments
        from pulp_stats_daily where day > (now() at time zone 'America/Mexico_City')::date - 30) x), '[]'::json),
    'ai_cost', coalesce((select json_agg(x order by x.usd desc) from (
        select task, sum(n) as n, sum(usd) as usd, round(sum(usd) / nullif(sum(n), 0), 5) as each
        from pulp_ai_cost where day > (now() at time zone 'utc')::date - 30 group by task) x), '[]'::json),
    'ai_cost_daily', coalesce((select json_agg(x order by x.day) from (
        select day, sum(usd) as usd from pulp_ai_cost where day > (now() at time zone 'utc')::date - 30 group by day) x), '[]'::json),
    'feedback', (select json_build_object('answers', count(*), 'avg', round(avg(score)::numeric, 2),
                   'last_7', count(*) filter (where at > now() - interval '7 days'))
                 from pulp_feedback)
  ) into res;
  return res;
end;
$$;

revoke all on function public.pulp_admin_current(uuid, text) from public, anon, authenticated;
revoke all on function public.pulp_admin_users(text, int) from public, anon, authenticated;
revoke all on function public.pulp_admin_user(text) from public, anon, authenticated;
revoke all on function public.pulp_admin_dashboard() from public, anon, authenticated;
grant execute on function public.pulp_admin_current(uuid, text) to service_role;
grant execute on function public.pulp_admin_users(text, int) to service_role;
grant execute on function public.pulp_admin_user(text) to service_role;
grant execute on function public.pulp_admin_dashboard() to service_role;

-- Switches the panel changes (Interruptores): each row wins over the Cloudflare variable of the same name.
-- Read by functions/_lib/settings.js (api/pay.js, api/files.js, api/ai.js). Deleting a row goes back to Cloudflare's value.
create table if not exists public.pulp_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  who text
);
alter table public.pulp_settings enable row level security;
grant select, insert, update, delete on public.pulp_settings to service_role;
revoke all on public.pulp_settings from anon, authenticated;

-- Real AI spend measured by the AI server (functions/api/ai.js) from the token counts, per day (UTC) and task
-- (identify, explain, quote, panels, translate, translate2). The panel shows the cost per page of each translation engine.
create table if not exists public.pulp_ai_cost (
  day date not null default (now() at time zone 'utc')::date,
  task text not null,
  n integer not null default 0,
  usd numeric(12, 6) not null default 0,
  primary key (day, task)
);
alter table public.pulp_ai_cost enable row level security;
grant select, insert, update on public.pulp_ai_cost to service_role;
revoke all on public.pulp_ai_cost from anon, authenticated;
create or replace function public.pulp_ai_cost_add(p_task text, p_usd numeric)
returns void
language sql
security definer
set search_path = public
as $$
  insert into pulp_ai_cost (day, task, n, usd) values ((now() at time zone 'utc')::date, left(p_task, 20), 1, greatest(p_usd, 0))
  on conflict (day, task) do update set n = pulp_ai_cost.n + 1, usd = pulp_ai_cost.usd + excluded.usd;
$$;
revoke all on function public.pulp_ai_cost_add(text, numeric) from public, anon, authenticated;
grant execute on function public.pulp_ai_cost_add(text, numeric) to service_role;
