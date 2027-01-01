-- Contador de visitas exclusivo do Showroom
create table if not exists public.showroom_visit_events (
  id uuid primary key default gen_random_uuid(),
  viewed_at timestamptz not null default now(),
  dedupe_hash text not null,
  visitor_hash text not null,
  constraint showroom_visit_events_dedupe_hash_key unique (dedupe_hash)
);

create index if not exists showroom_visit_events_viewed_at_idx
  on public.showroom_visit_events (viewed_at desc);
create index if not exists showroom_visit_events_viewer_viewed_idx
  on public.showroom_visit_events (visitor_hash, viewed_at desc);

alter table public.showroom_visit_events enable row level security;
revoke all on table public.showroom_visit_events from anon, authenticated;
grant insert, select on table public.showroom_visit_events to service_role;

create or replace function public.admin_showroom_visit_stats(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.' using errcode = '42501';
  end if;

  if v_to - v_from > 730 then
    raise exception 'O período máximo de consulta é de 24 meses.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'today', (
      select count(*) from public.showroom_visit_events e
      where e.viewed_at >= (v_today::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((v_today + 1)::timestamp at time zone 'America/Sao_Paulo')
    ),
    'last7', (
      select count(*) from public.showroom_visit_events e
      where e.viewed_at >= ((v_today - 6)::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((v_today + 1)::timestamp at time zone 'America/Sao_Paulo')
    ),
    'month', (
      select count(*) from public.showroom_visit_events e
      where e.viewed_at >= (date_trunc('month', v_today::timestamp)::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((date_trunc('month', v_today::timestamp) + interval '1 month') at time zone 'America/Sao_Paulo')
    ),
    'today_unique', (
      select count(distinct e.visitor_hash) from public.showroom_visit_events e
      where e.viewed_at >= (v_today::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((v_today + 1)::timestamp at time zone 'America/Sao_Paulo')
    ),
    'last7_unique', (
      select count(distinct e.visitor_hash) from public.showroom_visit_events e
      where e.viewed_at >= ((v_today - 6)::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((v_today + 1)::timestamp at time zone 'America/Sao_Paulo')
    ),
    'month_unique', (
      select count(distinct e.visitor_hash) from public.showroom_visit_events e
      where e.viewed_at >= (date_trunc('month', v_today::timestamp)::timestamp at time zone 'America/Sao_Paulo')
        and e.viewed_at < ((date_trunc('month', v_today::timestamp) + interval '1 month') at time zone 'America/Sao_Paulo')
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day::date::text,
        'visits', coalesce(x.visits, 0),
        'unique_estimated', coalesce(x.unique_estimated, 0)
      ) order by d.day)
      from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') as d(day)
      left join (
        select (e.viewed_at at time zone 'America/Sao_Paulo')::date as day,
               count(*) as visits,
               count(distinct e.visitor_hash) as unique_estimated
        from public.showroom_visit_events e
        where e.viewed_at >= (v_from::timestamp at time zone 'America/Sao_Paulo')
          and e.viewed_at < ((v_to + 1)::timestamp at time zone 'America/Sao_Paulo')
        group by 1
      ) x on x.day = d.day::date
    ), '[]'::jsonb),
    'weekdays', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'visits', w.visits) order by w.weekday)
      from (
        select extract(isodow from (e.viewed_at at time zone 'America/Sao_Paulo'))::int as weekday,
               count(*) as visits
        from public.showroom_visit_events e
        where e.viewed_at >= (v_from::timestamp at time zone 'America/Sao_Paulo')
          and e.viewed_at < ((v_to + 1)::timestamp at time zone 'America/Sao_Paulo')
        group by 1
      ) w
    ), '[]'::jsonb),
    'monthly', coalesce((
      select jsonb_agg(jsonb_build_object('month', m.month::date::text, 'visits', coalesce(x.visits, 0)) order by m.month)
      from generate_series(
        (date_trunc('month', v_today::timestamp) - interval '11 months'),
        date_trunc('month', v_today::timestamp),
        interval '1 month'
      ) as m(month)
      left join (
        select date_trunc('month', e.viewed_at at time zone 'America/Sao_Paulo')::date as month,
               count(*) as visits
        from public.showroom_visit_events e
        where e.viewed_at >= ((date_trunc('month', v_today::timestamp) - interval '11 months') at time zone 'America/Sao_Paulo')
          and e.viewed_at < ((date_trunc('month', v_today::timestamp) + interval '1 month') at time zone 'America/Sao_Paulo')
        group by 1
      ) x on x.month = m.month::date
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_showroom_visit_stats(date, date) from public, anon;
grant execute on function public.admin_showroom_visit_stats(date, date) to authenticated;
