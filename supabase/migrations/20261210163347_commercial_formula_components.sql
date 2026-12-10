create table if not exists public.commercial_formula_components (
 id uuid primary key default gen_random_uuid(),
 formulation_id uuid not null references public.lab_formulations(id) on delete restrict,
 commercial_product_id uuid not null references public.commercial_stock_products(id) on delete restrict,
 component_type text not null check (component_type in ('packaging','label','cap','auxiliary','other')),
 quantity_per_unit numeric not null default 1 check (quantity_per_unit>0),
 unit text not null default 'un',
 notes text,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(formulation_id,commercial_product_id,component_type)
);
create index if not exists commercial_formula_components_formula_idx on public.commercial_formula_components(formulation_id);
alter table public.commercial_formula_components enable row level security;
drop policy if exists commercial_formula_components_admin on public.commercial_formula_components;
create policy commercial_formula_components_admin on public.commercial_formula_components for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_formula_components to authenticated;