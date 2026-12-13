-- Pulp Reader cloud library (Pro): the list of comic files each person keeps in the private R2 bucket.
-- Run once in Supabase > SQL Editor (project Pulp_reader), after supabase/founders.sql. Safe to run again.
--
-- The files themselves live in Cloudflare R2 (binding PULP_FILES); this table is only the list.
-- People can read their own rows; only the server (functions/api/files.js, with the secret key) writes them.
create table if not exists public.pulp_cloud_files (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,                 -- the app's comic id (file name:size), same as in the synced library
  k text not null,                  -- R2 object key, u/<user id>/<sha256 of id>
  bytes bigint not null,
  name text,
  title text,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.pulp_cloud_files enable row level security;
drop policy if exists "own cloud files" on public.pulp_cloud_files;
create policy "own cloud files" on public.pulp_cloud_files for select to authenticated using (user_id = auth.uid());
grant select on public.pulp_cloud_files to authenticated;
grant select, insert, update, delete on public.pulp_cloud_files to service_role;

-- who is asking, whether they have Pro, and how much they store: {"user_id", "pro", "used", "n"}
create or replace function public.pulp_cloud_me()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
  m text := lower(coalesce(auth.jwt() ->> 'email', ''));
  p boolean;
  used bigint;
  n integer;
begin
  if u is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if m <> '' then
    update pulp_entitlements set user_id = u where user_id is null and lower(email) = m;
  end if;
  select exists (select 1 from pulp_entitlements where user_id = u and plan = 'pro' and not revoked and (expires_at is null or expires_at > now())) into p;
  select coalesce(sum(bytes), 0), count(*) into used, n from pulp_cloud_files where user_id = u;
  return json_build_object('user_id', u, 'pro', p, 'used', used, 'n', n);
end;
$$;
revoke all on function public.pulp_cloud_me() from public, anon;
grant execute on function public.pulp_cloud_me() to authenticated;

-- To give someone Pro by hand (yourself, a tester), replace the email and run:
-- insert into public.pulp_entitlements (ref, email, plan, source) values ('manual-pro-1', 'person@example.com', 'pro', 'manual');
