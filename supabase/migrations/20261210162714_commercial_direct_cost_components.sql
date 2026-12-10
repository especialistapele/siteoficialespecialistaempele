alter table public.commercial_product_cost_settings
 add column if not exists packaging_per_unit numeric not null default 0 check (packaging_per_unit>=0),
 add column if not exists label_per_unit numeric not null default 0 check (label_per_unit>=0),
 add column if not exists cap_per_unit numeric not null default 0 check (cap_per_unit>=0),
 add column if not exists auxiliary_per_unit numeric not null default 0 check (auxiliary_per_unit>=0),
 add column if not exists other_direct_per_unit numeric not null default 0 check (other_direct_per_unit>=0);