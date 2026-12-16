-- Pulp Reader feedback (run once in Supabase > SQL Editor, project Pulp_reader). Safe to run again.
--
-- The app (web/feedback.js) sends answers to /api/feedback (functions/api/feedback.js), which writes them here with
-- the Supabase secret key. Nobody reads or writes this table from the app: no policies, no grants to anon or
-- signed-in users. Joaquin reads it on the private /api/stats page, or here with the queries at the end.
--
-- asked: menu  = the "Danos tu opinión" form (library footer or account sheet)
--        first = the card after the first comic read to the end
--        trial = the card when the trial-ended plans were closed without paying
-- score: 1 to 5 (😣 🙁 😐 🙂 😍), comment and email optional. device = the same anonymous id as pulp_events
-- (empty on devices that opted out with ?nostats=1).
create table if not exists public.pulp_feedback (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  device text,
  asked text not null,
  score smallint check (score between 1 and 5),
  comment text,
  email text,
  st text,        -- trial | over | paid
  plan text,      -- free | basic | founder | standard | pro
  td int,         -- days since this device's trial started
  tc int,         -- comics used of the trial
  lib int,        -- comics in the library
  acct boolean,   -- signed in
  pwa boolean,    -- installed
  lang text,
  dev text,       -- phone | tablet | desktop
  country text
);
create index if not exists pulp_feedback_at on public.pulp_feedback (at desc);
alter table public.pulp_feedback enable row level security;
grant select, insert, delete on public.pulp_feedback to service_role;
revoke all on public.pulp_feedback from anon, authenticated;

-- Summary by where it was asked: how many answers, average face, how many wrote something
create or replace view public.pulp_feedback_summary with (security_invoker = true) as
select asked,
       count(*)                                   as answers,
       round(avg(score)::numeric, 2)              as avg_score,
       count(*) filter (where score <= 2)         as unhappy,
       count(*) filter (where score >= 4)         as happy,
       count(*) filter (where comment is not null) as with_comment,
       count(*) filter (where email is not null)   as with_email,
       max(at)                                    as last_at
from public.pulp_feedback
group by asked
order by answers desc;
grant select on public.pulp_feedback_summary to service_role;
revoke all on public.pulp_feedback_summary from anon, authenticated;

-- To look at it here: select * from pulp_feedback_summary;  select * from pulp_feedback order by at desc limit 50;
