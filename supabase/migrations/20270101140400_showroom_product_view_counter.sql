alter table public.showroom_visit_events
  add column if not exists event_type text not null default 'page',
  add column if not exists product_id uuid null references public.catalog_products(id) on delete set null;

create index if not exists showroom_visit_events_product_date_idx
  on public.showroom_visit_events (product_id, viewed_at desc)
  where event_type = 'product';

create or replace function public.admin_showroom_product_stats(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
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

  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', ranked.product_id,
    'name', ranked.name,
    'category', ranked.category,
    'views', ranked.views
  ) order by ranked.views desc, ranked.name), '[]'::jsonb)
  into v_result
  from (
    select p.id as product_id, p.name, p.category, count(e.id)::bigint as views
    from public.catalog_products p
    left join public.showroom_visit_events e
      on e.product_id = p.id
      and e.event_type = 'product'
      and e.viewed_at >= (v_from::timestamp at time zone 'America/Sao_Paulo')
      and e.viewed_at < ((v_to + 1)::timestamp at time zone 'America/Sao_Paulo')
    where p.published = true
    group by p.id, p.name, p.category
  ) ranked;

  return jsonb_build_object('products', v_result);
end;
$$;

revoke all on function public.admin_showroom_product_stats(date, date) from public, anon;
grant execute on function public.admin_showroom_product_stats(date, date) to authenticated;
