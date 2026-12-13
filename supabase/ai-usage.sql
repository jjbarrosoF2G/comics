-- Pulp Reader AI server: daily usage counter (run once in Supabase > SQL Editor, project Pulp_reader).
-- The AI server (functions/api/ai.js) calls pulp_ai_take with the person's own sign-in token,
-- so Supabase itself checks who is asking. People can read their own counts but never lower them.
create table if not exists public.pulp_ai_usage (
  user_id uuid not null,
  day date not null,
  kind text not null,
  n integer not null default 0,
  primary key (user_id, day, kind)
);
alter table public.pulp_ai_usage enable row level security;
drop policy if exists "read own ai usage" on public.pulp_ai_usage;
create policy "read own ai usage" on public.pulp_ai_usage for select to authenticated using ((select auth.uid()) = user_id);

-- adds one use of p_kind for the signed-in person today (UTC) and one to the total for everyone;
-- returns {"used": uses by this person today, "total": uses by everyone today}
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
  return json_build_object('used', mine, 'total', everyone);
end;
$$;
revoke all on function public.pulp_ai_take(text) from public, anon;
grant execute on function public.pulp_ai_take(text) to authenticated;
