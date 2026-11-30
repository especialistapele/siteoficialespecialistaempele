-- Controle de estoque do Laboratório Digital: matérias-primas, utensílios e movimentações.
alter table public.lab_raw_materials
  add column if not exists stock_quantity numeric not null default 0 check (stock_quantity >= 0),
  add column if not exists stock_unit text not null default 'g',
  add column if not exists minimum_stock numeric not null default 0 check (minimum_stock >= 0);

create table if not exists public.lab_equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 180),
  category text, description text,
  stock_quantity numeric not null default 0 check (stock_quantity >= 0),
  stock_unit text not null default 'un',
  minimum_stock numeric not null default 0 check (minimum_stock >= 0),
  active boolean not null default true, notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists lab_equipment_name_idx on public.lab_equipment(name);

create table if not exists public.lab_stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('raw_material','equipment')),
  raw_material_id uuid references public.lab_raw_materials(id) on delete restrict,
  equipment_id uuid references public.lab_equipment(id) on delete restrict,
  movement_type text not null check (movement_type in ('entry','exit')),
  quantity numeric not null check (quantity > 0), unit text not null,
  reason text not null check (char_length(trim(reason)) between 2 and 500),
  movement_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint lab_stock_movement_target_check check (
    (item_type='raw_material' and raw_material_id is not null and equipment_id is null)
    or (item_type='equipment' and equipment_id is not null and raw_material_id is null)
  )
);
create index if not exists lab_stock_movements_date_idx on public.lab_stock_movements(movement_at desc);
create index if not exists lab_stock_movements_raw_idx on public.lab_stock_movements(raw_material_id, movement_at desc);
create index if not exists lab_stock_movements_equipment_idx on public.lab_stock_movements(equipment_id, movement_at desc);

create or replace function public.lab_apply_stock_movement()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_unit text; v_current numeric;
begin
  if new.item_type='raw_material' then
    select stock_quantity, stock_unit into v_current, v_unit
      from public.lab_raw_materials where id=new.raw_material_id and active=true for update;
    if not found then raise exception 'Matéria-prima não encontrada ou inativa.'; end if;
    if lower(v_unit) <> lower(new.unit) then raise exception 'A unidade da movimentação (%) deve ser igual à unidade cadastrada (%).', new.unit, v_unit; end if;
    if new.movement_type='exit' and v_current < new.quantity then raise exception 'Saldo insuficiente. Disponível: % %.', v_current, v_unit; end if;
    update public.lab_raw_materials set stock_quantity = case when new.movement_type='entry' then stock_quantity + new.quantity else stock_quantity - new.quantity end where id=new.raw_material_id;
  else
    select stock_quantity, stock_unit into v_current, v_unit
      from public.lab_equipment where id=new.equipment_id and active=true for update;
    if not found then raise exception 'Material/utensílio não encontrado ou inativo.'; end if;
    if lower(v_unit) <> lower(new.unit) then raise exception 'A unidade da movimentação (%) deve ser igual à unidade cadastrada (%).', new.unit, v_unit; end if;
    if new.movement_type='exit' and v_current < new.quantity then raise exception 'Saldo insuficiente. Disponível: % %.', v_current, v_unit; end if;
    update public.lab_equipment set stock_quantity = case when new.movement_type='entry' then stock_quantity + new.quantity else stock_quantity - new.quantity end where id=new.equipment_id;
  end if;
  return new;
end;
$$;
drop trigger if exists lab_stock_movement_apply on public.lab_stock_movements;
create trigger lab_stock_movement_apply before insert on public.lab_stock_movements
for each row execute function public.lab_apply_stock_movement();

drop trigger if exists lab_equipment_updated_at on public.lab_equipment;
create trigger lab_equipment_updated_at before update on public.lab_equipment
for each row execute function public.lab_set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['lab_equipment','lab_stock_movements'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists %I on public.%I',t||'_admin_only',t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t||'_admin_only',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.lab_write_audit_log()',t||'_audit',t);
  end loop;
end $$;
