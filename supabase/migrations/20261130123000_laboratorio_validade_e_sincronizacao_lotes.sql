-- Integra a Biblioteca de matérias-primas à rastreabilidade de lotes.
alter table public.lab_raw_materials
  add column if not exists expires_at date,
  add column if not exists expiry_indefinite boolean not null default false;

alter table public.lab_material_lots
  add column if not exists expiry_indefinite boolean not null default false,
  add column if not exists source_material_record boolean not null default false;

create unique index if not exists lab_material_lots_one_primary_per_material
  on public.lab_material_lots(raw_material_id)
  where source_material_record = true;

insert into public.lab_material_lots (
  raw_material_id, lot_code, supplier, received_at, harvested_at, expires_at,
  expiry_indefinite, quantity_received, quantity_available, unit,
  storage_conditions, notes, created_by, source_material_record
)
select m.id, trim(m.lot_number), m.supplier, m.received_date, m.harvest_date,
       m.expires_at, m.expiry_indefinite, m.stock_quantity, m.stock_quantity,
       m.stock_unit, m.storage_conditions, m.notes, m.created_by, true
from public.lab_raw_materials m
where nullif(trim(m.lot_number), '') is not null
  and not exists (
    select 1 from public.lab_material_lots l
    where l.raw_material_id = m.id and l.source_material_record = true
  );
