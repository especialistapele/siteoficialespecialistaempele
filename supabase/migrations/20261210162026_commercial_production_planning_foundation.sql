create table if not exists public.commercial_product_formula_links (
 id uuid primary key default gen_random_uuid(),
 manufactured_product_id uuid not null references public.lab_manufactured_products(id) on delete restrict,
 commercial_product_id uuid not null references public.commercial_stock_products(id) on delete restrict,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(manufactured_product_id),
 unique(commercial_product_id)
);
alter table public.commercial_product_formula_links enable row level security;
drop policy if exists commercial_product_formula_links_admin on public.commercial_product_formula_links;
create policy commercial_product_formula_links_admin on public.commercial_product_formula_links for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_product_formula_links to authenticated;

create table if not exists public.commercial_production_simulations (
 id uuid primary key default gen_random_uuid(), simulation_code text not null unique, title text,
 status text not null default 'draft' check (status in ('draft','reserved','converted','cancelled')),
 horizon_days integer check (horizon_days in (30,60,90)), lines jsonb not null default '[]'::jsonb,
 material_requirements jsonb not null default '[]'::jsonb, purchase_plan jsonb not null default '[]'::jsonb,
 cost_snapshot jsonb not null default '{}'::jsonb, notes text,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.commercial_production_simulations enable row level security;
drop policy if exists commercial_production_simulations_admin on public.commercial_production_simulations;
create policy commercial_production_simulations_admin on public.commercial_production_simulations for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_production_simulations to authenticated;

create table if not exists public.commercial_supplier_offers (
 id uuid primary key default gen_random_uuid(), raw_material_id uuid not null references public.lab_raw_materials(id) on delete restrict,
 supplier text not null, pack_quantity numeric not null check (pack_quantity>0), pack_unit text not null,
 pack_price numeric not null check (pack_price>=0), minimum_packs integer not null default 1 check (minimum_packs>0),
 lead_days integer check (lead_days is null or lead_days>=0), product_url text, active boolean not null default true,
 notes text, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists commercial_supplier_offers_material_idx on public.commercial_supplier_offers(raw_material_id,active);
alter table public.commercial_supplier_offers enable row level security;
drop policy if exists commercial_supplier_offers_admin on public.commercial_supplier_offers;
create policy commercial_supplier_offers_admin on public.commercial_supplier_offers for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_supplier_offers to authenticated;

create table if not exists public.commercial_material_reservations (
 id uuid primary key default gen_random_uuid(), simulation_id uuid not null references public.commercial_production_simulations(id) on delete restrict,
 raw_material_id uuid not null references public.lab_raw_materials(id) on delete restrict, quantity numeric not null check (quantity>0),
 unit text not null, status text not null default 'active' check (status in ('active','released','consumed')),
 reserved_by uuid references auth.users(id) on delete set null, reserved_at timestamptz not null default now(),
 released_at timestamptz, notes text
);
create unique index if not exists commercial_material_reservations_active_unique on public.commercial_material_reservations(simulation_id,raw_material_id) where status='active';
create index if not exists commercial_material_reservations_material_idx on public.commercial_material_reservations(raw_material_id,status);
alter table public.commercial_material_reservations enable row level security;
drop policy if exists commercial_material_reservations_admin on public.commercial_material_reservations;
create policy commercial_material_reservations_admin on public.commercial_material_reservations for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_material_reservations to authenticated;

create table if not exists public.commercial_product_cost_settings (
 id uuid primary key default gen_random_uuid(), manufactured_product_id uuid not null unique references public.lab_manufactured_products(id) on delete restrict,
 labor_per_unit numeric not null default 0 check (labor_per_unit>=0), energy_per_unit numeric not null default 0 check (energy_per_unit>=0),
 operating_per_unit numeric not null default 0 check (operating_per_unit>=0), variable_fees_percent numeric not null default 0 check (variable_fees_percent between 0 and 100),
 other_variable_per_unit numeric not null default 0 check (other_variable_per_unit>=0), updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.commercial_product_cost_settings enable row level security;
drop policy if exists commercial_product_cost_settings_admin on public.commercial_product_cost_settings;
create policy commercial_product_cost_settings_admin on public.commercial_product_cost_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_product_cost_settings to authenticated;

alter table public.lab_production_batches
 add column if not exists commercial_simulation_id uuid references public.commercial_production_simulations(id) on delete set null,
 add column if not exists commercial_cost_snapshot jsonb not null default '{}'::jsonb,
 add column if not exists commercial_planning_snapshot jsonb not null default '{}'::jsonb;

create or replace function public.reserve_commercial_material(p_simulation_id uuid,p_raw_material_id uuid,p_quantity numeric,p_unit text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_stock numeric; v_stock_unit text; v_reserved numeric; v_id uuid;
begin
 if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso restrito a administradores.'; end if;
 if p_quantity is null or p_quantity<=0 or nullif(trim(p_unit),'') is null then raise exception 'Quantidade e unidade da reserva inválidas.'; end if;
 perform 1 from public.lab_raw_materials where id=p_raw_material_id for update;
 select stock_quantity,stock_unit into v_stock,v_stock_unit from public.lab_raw_materials where id=p_raw_material_id;
 if not found then raise exception 'Matéria-prima não encontrada.'; end if;
 if lower(trim(v_stock_unit))<>lower(trim(p_unit)) then raise exception 'Unidade da reserva incompatível com o estoque. Não será feita conversão presumida.'; end if;
 select coalesce(sum(quantity),0) into v_reserved from public.commercial_material_reservations where raw_material_id=p_raw_material_id and status='active';
 if v_stock-v_reserved<p_quantity then raise exception 'Saldo disponível insuficiente. Disponível após reservas: % %.',v_stock-v_reserved,v_stock_unit; end if;
 insert into public.commercial_material_reservations(simulation_id,raw_material_id,quantity,unit,reserved_by)
 values(p_simulation_id,p_raw_material_id,p_quantity,p_unit,auth.uid())
 on conflict (simulation_id,raw_material_id) where status='active'
 do update set quantity=excluded.quantity,unit=excluded.unit,reserved_by=auth.uid(),reserved_at=now()
 returning id into v_id;
 update public.commercial_production_simulations set status='reserved',updated_at=now() where id=p_simulation_id;
 return v_id;
end; $$;
revoke all on function public.reserve_commercial_material(uuid,uuid,numeric,text) from public,anon;
grant execute on function public.reserve_commercial_material(uuid,uuid,numeric,text) to authenticated;
