-- Pulp Reader: AI credit packs never expire (before December 22, 2026 they lasted 12 months).
-- Run once in Supabase > SQL Editor, project Pulp_reader, after credits.sql and after the server version that no longer
-- sends an end date for packs is live. Safe to run again. Touches only the packs: plans, the monthly credits (they still
-- reset) and plan-rank.sql stay as they are.

-- new packs: no end date ("infinity" is later than any date, so every check that compares expires_at still works)
alter table public.pulp_credit_packs alter column expires_at set default 'infinity';
-- packs already sold or given, also any that had run out of time
update public.pulp_credit_packs set expires_at = 'infinity' where expires_at <> 'infinity';

-- the same pulp_credit_take as in credits.sql, but packs are used oldest first now that none ends before another
create or replace function public.pulp_credit_take(p_user uuid, p_cost integer, p_allow integer, p_period text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  used_now integer;
  pk text;
  em text;
begin
  if p_user is null or p_cost is null or p_cost < 0 or p_period !~ '^(trial|\d{4}-\d{2})$' then
    raise exception 'bad credit request';
  end if;
  insert into pulp_credit_use (user_id, period, used) values (p_user, p_period, 0) on conflict do nothing;
  select used into used_now from pulp_credit_use where user_id = p_user and period = p_period for update;
  if p_cost = 0 or used_now + p_cost <= coalesce(p_allow, 0) then
    update pulp_credit_use set used = used + p_cost, updated_at = now() where user_id = p_user and period = p_period;
    return json_build_object('ok', true, 'from', 'plan', 'left', greatest(coalesce(p_allow, 0) - used_now - p_cost, 0),
                             'packs', pulp_credit_packs_left(p_user));
  end if;
  select lower(email) into em from auth.users where id = p_user;
  select ref into pk from pulp_credit_packs
    where not revoked and expires_at > now() and credits - used >= p_cost
      and (user_id = p_user or (user_id is null and lower(email) = em))
    order by expires_at, created_at limit 1 for update;
  if pk is not null then
    update pulp_credit_packs set used = used + p_cost, user_id = coalesce(user_id, p_user) where ref = pk;
    return json_build_object('ok', true, 'from', 'pack', 'pack', pk, 'left', greatest(coalesce(p_allow, 0) - used_now, 0),
                             'packs', pulp_credit_packs_left(p_user));
  end if;
  return json_build_object('ok', false, 'left', greatest(coalesce(p_allow, 0) - used_now, 0), 'packs', pulp_credit_packs_left(p_user));
end;
$$;

select count(*) as paquetes, count(*) filter (where expires_at <> 'infinity') as con_vencimiento,
       'Listo: los créditos comprados ya no vencen' as resultado
  from public.pulp_credit_packs;
