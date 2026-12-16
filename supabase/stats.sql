-- Pulp Reader anonymous usage counts (run once in Supabase > SQL Editor, project Pulp_reader). Safe to run again.
--
-- The app (web/stats.js) sends a few anonymous events to /api/ev (functions/api/ev.js), which writes them here
-- with the Supabase secret key. Each row is one event from one device: a random id made in the browser, never
-- linked to an account, an email, a comic or a file name. Country comes from Cloudflare; no IP is stored.
-- Nobody reads or writes this table from the app: no policies, no grants to anon or signed-in users.
--
-- Events: first (first visit on a device; old = it was already using the beta before counting started),
--         day (opened the app that day), add (n comics added), open (a comic opened, once per comic per day;
--         n = 1 when it was new to the trial), trial_end (why = days | comics), wall (trial-ended plans shown),
--         checkout (payment window opened, pl = founder | basic-, plus-, pro-month | -year), paid, signin,
--         sample (a free public-domain sample was downloaded from the empty library or "Free classics").
create table if not exists public.pulp_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  device text not null,
  kind text not null,
  st text,        -- trial | over | paid
  plan text,      -- free | basic | founder | standard | pro
  td int,         -- days since this device's trial started
  tc int,         -- comics used of the trial
  lib int,        -- comics in the library
  n int,
  pl text,
  why text,
  old boolean,
  acct boolean,   -- signed in (which account is not sent)
  pwa boolean,    -- installed on the home screen / as an app
  lang text,
  dev text,       -- phone | tablet | desktop
  country text
);
create index if not exists pulp_events_at on public.pulp_events (at);
create index if not exists pulp_events_device on public.pulp_events (device, kind);
alter table public.pulp_events enable row level security;
-- no policies on purpose; let the secret key (service_role) write, read and prune it
grant select, insert, delete on public.pulp_events to service_role;
revoke all on public.pulp_events from anon, authenticated;

-- Day by day (Mexico City time), last 90 days
create or replace view public.pulp_stats_daily with (security_invoker = true) as
select (at at time zone 'America/Mexico_City')::date as day,
       count(distinct device) filter (where kind = 'first' and old is not true) as new_people,
       count(distinct device)                                          as active_people,
       count(distinct device) filter (where kind = 'open')             as people_reading,
       count(*) filter (where kind = 'open')                           as comics_opened,
       coalesce(sum(n) filter (where kind = 'add'), 0)                 as comics_added,
       count(distinct device) filter (where kind = 'trial_end')        as trials_ended,
       count(distinct device) filter (where kind = 'wall')             as saw_plans_wall,
       count(distinct device) filter (where kind = 'checkout')         as opened_checkout,
       count(*) filter (where kind = 'paid')                           as payments,
       count(distinct device) filter (where kind = 'signin')           as sign_ins
from public.pulp_events
where at > now() - interval '90 days'
group by 1
order by 1 desc;

-- The whole path, all time: how many devices got to each step
create or replace view public.pulp_stats_funnel with (security_invoker = true) as
with d as (
  select device,
         bool_or(kind = 'add') as added,
         count(*) filter (where kind = 'open') as opens,
         count(distinct (at at time zone 'America/Mexico_City')::date) as days,
         bool_or(kind = 'trial_end') as ended,
         bool_or(kind = 'wall') as wall,
         bool_or(kind = 'checkout') as checkout,
         bool_or(kind = 'paid') as paid,
         bool_or(kind = 'signin' or acct) as signed
  from public.pulp_events group by device
)
select count(*)                              as people,
       count(*) filter (where added)         as added_a_comic,
       count(*) filter (where opens >= 1)    as read_1_or_more,
       count(*) filter (where opens >= 3)    as read_3_or_more,
       count(*) filter (where days >= 2)     as came_back_another_day,
       count(*) filter (where signed)        as signed_in,
       count(*) filter (where ended)         as trial_ended,
       count(*) filter (where wall)          as saw_plans_wall,
       count(*) filter (where checkout)      as opened_checkout,
       count(*) filter (where paid)          as paid
from d;

-- Where people are and what they use (last 90 days)
create or replace view public.pulp_stats_where with (security_invoker = true) as
select coalesce(country, '??') as country,
       count(distinct device) as people,
       count(distinct device) filter (where dev = 'phone')   as phone,
       count(distinct device) filter (where dev = 'tablet')  as tablet,
       count(distinct device) filter (where dev = 'desktop') as desktop,
       count(distinct device) filter (where pwa)             as installed,
       count(distinct device) filter (where lang = 'en')     as english,
       count(distinct device) filter (where kind = 'paid')   as paid
from public.pulp_events
where at > now() - interval '90 days'
group by 1
order by 2 desc;

grant select on public.pulp_stats_daily, public.pulp_stats_funnel, public.pulp_stats_where to service_role;
revoke all on public.pulp_stats_daily, public.pulp_stats_funnel, public.pulp_stats_where from anon, authenticated;

-- To look at it here: select * from pulp_stats_funnel;  select * from pulp_stats_daily;  select * from pulp_stats_where;
