-- Pulp Reader admin panel: which app version each person runs (Usuarios y planes > Versión).
-- Run once in Supabase > SQL Editor, project Pulp_reader. Safe to run again, in any order with the other files.
--
-- Each signed-in device writes its own entry in the synced library document (pulp_library.doc -> devices):
-- name, last day used, and since PR 124 the app version as "PR number|build date". This reads only those three
-- things, never the comics. Only the server (secret key) may call it, after functions/api/admin.js checks the admin.
-- Answer: { user_id: [{ name, at, v }, ...] }, the device used last first. v is null on versions before PR 124.
create or replace function public.pulp_admin_versions(p_users uuid[])
returns json
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(json_object_agg(x.user_id, x.devs), '{}'::json) from (
    select l.user_id,
           json_agg(json_build_object('name', left(d.value ->> 'name', 40), 'at', left(d.value ->> 'at', 10), 'v', left(d.value ->> 'v', 30))
                    order by d.value ->> 'at' desc nulls last, d.value ->> 'v' desc nulls last) as devs
    from pulp_library l
    cross join lateral jsonb_each(case when jsonb_typeof(l.doc -> 'devices') = 'object' then l.doc -> 'devices' else '{}'::jsonb end) d
    where l.user_id = any(p_users) and jsonb_typeof(d.value) = 'object'
    group by l.user_id
  ) x;
$$;
revoke all on function public.pulp_admin_versions(uuid[]) from public, anon, authenticated;
grant execute on function public.pulp_admin_versions(uuid[]) to service_role;

select 'Listo: app-versions.sql' as resultado;
