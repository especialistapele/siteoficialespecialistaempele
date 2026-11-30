alter table public.lab_raw_materials
  add column if not exists purchase_price numeric(12,2),
  add column if not exists purchase_pack_quantity numeric(14,3) not null default 1;

alter table public.lab_equipment
  add column if not exists purchase_price numeric(12,2),
  add column if not exists purchase_pack_quantity numeric(14,3) not null default 1;

alter table public.clinic_stock_items
  add column if not exists purchase_price numeric(12,2),
  add column if not exists purchase_pack_quantity numeric(14,3) not null default 1;

alter table public.lab_raw_materials
  add constraint lab_raw_materials_purchase_price_nonnegative
  check (purchase_price is null or purchase_price >= 0);
alter table public.lab_raw_materials
  add constraint lab_raw_materials_purchase_pack_quantity_positive
  check (purchase_pack_quantity > 0);

alter table public.lab_equipment
  add constraint lab_equipment_purchase_price_nonnegative
  check (purchase_price is null or purchase_price >= 0);
alter table public.lab_equipment
  add constraint lab_equipment_purchase_pack_quantity_positive
  check (purchase_pack_quantity > 0);

alter table public.clinic_stock_items
  add constraint clinic_stock_items_purchase_price_nonnegative
  check (purchase_price is null or purchase_price >= 0);
alter table public.clinic_stock_items
  add constraint clinic_stock_items_purchase_pack_quantity_positive
  check (purchase_pack_quantity > 0);
