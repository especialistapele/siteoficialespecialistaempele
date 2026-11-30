-- Indices auxiliares para as chaves de autoria do Estoque Clinico.
create index if not exists clinic_stock_items_created_by_idx on public.clinic_stock_items(created_by);
create index if not exists clinic_stock_lots_created_by_idx on public.clinic_stock_lots(created_by);
create index if not exists clinic_stock_movements_created_by_idx on public.clinic_stock_movements(created_by);
create index if not exists clinic_sterilization_cycles_created_by_idx on public.clinic_sterilization_cycles(created_by);
create index if not exists clinic_equipment_maintenance_created_by_idx on public.clinic_equipment_maintenance(created_by);
