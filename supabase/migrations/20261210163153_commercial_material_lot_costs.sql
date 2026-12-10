create table if not exists public.commercial_material_lot_costs (
 id uuid primary key default gen_random_uuid(),
 material_lot_id uuid not null unique references public.lab_material_lots(id) on delete restrict,
 raw_material_id uuid not null references public.lab_raw_materials(id) on delete restrict,
 total_cost numeric not null check (total_cost>=0),
 quantity_received numeric not null check (quantity_received>0),
 unit text not null,
 purchase_date date,
 supplier_snapshot text,
 notes text,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists commercial_material_lot_costs_material_idx on public.commercial_material_lot_costs(raw_material_id,purchase_date desc);
alter table public.commercial_material_lot_costs enable row level security;
drop policy if exists commercial_material_lot_costs_admin on public.commercial_material_lot_costs;
create policy commercial_material_lot_costs_admin on public.commercial_material_lot_costs for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_material_lot_costs to authenticated;