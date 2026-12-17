-- Pulp Reader shared details (run once in Supabase > SQL Editor, project Pulp_reader). Safe to run again.
--
-- Readers who turn on "Compartir datos" (account sheet, off by default) share the series, issue, publisher, year,
-- writer, artist and genre they filled in, and get missing details for their comics from other readers.
-- A comic is matched by a fingerprint of its file (sha-256 of size and page count), never by its name or pictures.
--
-- Abuse protection:
--   * only signed-in readers; one vote per reader per comic and field (a new value replaces the old one)
--   * a value is handed out only when at least 3 different readers sent the same value (letters and digits compared,
--     case ignored) and they are more than half of the readers who sent that field
--   * any reader can report a value; it is hidden once 2 readers reported it and reports reach half its votes
--   * at most 100 comics per call and 3000 values per reader per day; values up to 120 characters
-- The app talks to the three functions below with the reader's own token. Nobody can read the tables directly.
create table if not exists public.pulp_shared_meta (
  fp text not null,
  field text not null,
  value text not null,
  vkey text not null,
  user_id uuid not null,
  at timestamptz not null default now(),
  primary key (fp, field, user_id)
);
create index if not exists pulp_shared_meta_v on public.pulp_shared_meta (fp, field, vkey);
create index if not exists pulp_shared_meta_u on public.pulp_shared_meta (user_id, at desc);
create table if not exists public.pulp_shared_reports (
  fp text not null,
  field text not null,
  vkey text not null,
  user_id uuid not null,
  at timestamptz not null default now(),
  primary key (fp, field, vkey, user_id)
);
alter table public.pulp_shared_meta enable row level security;
alter table public.pulp_shared_reports enable row level security;
revoke all on public.pulp_shared_meta from anon, authenticated;
revoke all on public.pulp_shared_reports from anon, authenticated;

create or replace function public.pulp_meta_vkey(v text) returns text
language sql immutable as $$ select lower(regexp_replace(coalesce(v, ''), '[^[:alnum:]]+', '', 'g')) $$;

-- share: p_items = [{"fp": "<hex>", "f": {"series": "Saga", "issue": "1", ...}}, ...]; returns how many values were kept
create or replace function public.pulp_meta_share(p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  it jsonb; f text; v text; k text; n int := 0; today int;
begin
  if uid is null then raise exception 'signin'; end if;
  if jsonb_typeof(p_items) <> 'array' then return 0; end if;
  select count(*) into today from pulp_shared_meta where user_id = uid and at > now() - interval '1 day';
  for it in select value from jsonb_array_elements(p_items) with ordinality as x(value, i) where i <= 100 loop
    if coalesce(it->>'fp', '') !~ '^[0-9a-f]{32,64}$' or jsonb_typeof(it->'f') <> 'object' then continue; end if;
    foreach f in array array['series', 'issue', 'publisher', 'year', 'writer', 'artist', 'genre'] loop
      exit when today + n >= 3000;
      v := btrim(coalesce(it->'f'->>f, ''));
      k := pulp_meta_vkey(v);
      if k = '' or length(v) > 120 then continue; end if;
      insert into pulp_shared_meta (fp, field, value, vkey, user_id) values (it->>'fp', f, v, k, uid)
        on conflict (fp, field, user_id) do update set value = excluded.value, vkey = excluded.vkey, at = now()
        where pulp_shared_meta.vkey is distinct from excluded.vkey;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- get: the agreed value of each field for up to 200 fingerprints
create or replace function public.pulp_meta_get(p_fps text[]) returns table (r_fp text, r_field text, r_value text, r_votes int)
language plpgsql security definer stable set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'signin'; end if;
  return query
  with want as (select distinct x as fp from unnest(p_fps[1:200]) as x),
  sp as (   -- each spelling of a value; the most used one is handed out (mixed case wins a tie: "Saga" over "SAGA")
    select m.fp, m.field, m.vkey, m.value, count(*)::int as c
    from pulp_shared_meta m join want w on w.fp = m.fp
    group by m.fp, m.field, m.vkey, m.value),
  v as (
    select sp.fp, sp.field, sp.vkey, sum(sp.c)::int as votes,
           (array_agg(sp.value order by sp.c desc, (sp.value ~ '[a-z]' and sp.value ~ '[A-Z]') desc, sp.value))[1] as value
    from sp group by sp.fp, sp.field, sp.vkey),
  rep as (
    select r.fp, r.field, r.vkey, count(*)::int as reps
    from pulp_shared_reports r join want w on w.fp = r.fp
    group by r.fp, r.field, r.vkey),
  best as (
    select v.fp, v.field, v.value, v.votes, coalesce(rep.reps, 0) as reps,
           row_number() over (partition by v.fp, v.field order by v.votes desc, v.vkey) as rn,
           sum(v.votes) over (partition by v.fp, v.field) as total
    from v left join rep on rep.fp = v.fp and rep.field = v.field and rep.vkey = v.vkey)
  select b.fp, b.field, b.value, b.votes from best b
  where b.rn = 1 and b.votes >= 3 and b.votes * 2 > b.total and not (b.reps >= 2 and b.reps * 2 >= b.votes);
end $$;

-- report a wrong value (the reader's own vote for it is dropped too)
create or replace function public.pulp_meta_report(p_fp text, p_field text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); k text := pulp_meta_vkey(p_value);
begin
  if uid is null then raise exception 'signin'; end if;
  if coalesce(p_fp, '') !~ '^[0-9a-f]{32,64}$' or k = '' or p_field not in ('series', 'issue', 'publisher', 'year', 'writer', 'artist', 'genre') then return; end if;
  insert into pulp_shared_reports (fp, field, vkey, user_id) values (p_fp, p_field, k, uid) on conflict do nothing;
  delete from pulp_shared_meta where fp = p_fp and field = p_field and user_id = uid and vkey = k;
end $$;

revoke all on function public.pulp_meta_share(jsonb) from public, anon;
revoke all on function public.pulp_meta_get(text[]) from public, anon;
revoke all on function public.pulp_meta_report(text, text, text) from public, anon;
grant execute on function public.pulp_meta_share(jsonb) to authenticated;
grant execute on function public.pulp_meta_get(text[]) to authenticated;
grant execute on function public.pulp_meta_report(text, text, text) to authenticated;

-- To look at it here: select field, count(*), count(distinct user_id) from pulp_shared_meta group by 1;
--                     select * from pulp_shared_reports order by at desc limit 50;
