-- Pulp Reader: "Delete my account" (run once in Supabase > SQL Editor, project Pulp_reader). Safe to run again.
--
-- The app calls POST /api/account?op=delete (functions/api/account.js). That server deletes the person's cloud
-- library files in R2 first, then calls pulp_delete_me() with the person's own sign-in token, so Supabase itself
-- checks who is asking: nobody can delete someone else's account.
--
-- What goes: the synced library (pulp_library), the AI usage counts (pulp_ai_usage), the cloud file list
-- (pulp_cloud_files) and the sign-in (auth.users). What stays: purchase records (pulp_entitlements), unlinked
-- from the account (user_id becomes null), because tax law asks us to keep them; and the anonymous usage events
-- (pulp_events), which never had an account or email in them.
create or replace function public.pulp_delete_me()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
begin
  if u is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if to_regclass('public.pulp_library') is not null then
    execute 'delete from public.pulp_library where user_id = $1' using u;
  end if;
  if to_regclass('public.pulp_cloud_files') is not null then
    execute 'delete from public.pulp_cloud_files where user_id = $1' using u;
  end if;
  if to_regclass('public.pulp_ai_usage') is not null then
    execute 'delete from public.pulp_ai_usage where user_id = $1' using u;
  end if;
  if to_regclass('public.pulp_entitlements') is not null then
    execute 'update public.pulp_entitlements set user_id = null where user_id = $1' using u;
  end if;
  delete from auth.users where id = u;
  return json_build_object('deleted', true);
end;
$$;
revoke all on function public.pulp_delete_me() from public, anon;
grant execute on function public.pulp_delete_me() to authenticated;
