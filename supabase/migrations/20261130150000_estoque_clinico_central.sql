-- Estoque Clinico central da Especialista em Pele.
-- Estruturas independentes do Laboratorio Digital; saldo central com distribuicoes registradas por destino.

create table if not exists public.clinic_stock_items (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null check (char_length(trim(name)) between 2 and 180),
  category text not null check (category in ('facial','corporal','capilar','insumo','esterilizavel','equipamento')),
  subcategory text, brand text, manufacturer text, supplier text, description text,
  stock_unit text not null default 'un',
  stock_quantity numeric(14,3) not null default 0 check (stock_quantity >= 0),
  minimum_stock numeric(14,3) not null default 0 check (minimum_stock >= 0),
  expiry_policy text not null default 'not_informed' check (expiry_policy in ('date','indefinite','not_informed','not_applicable')),
  storage_location text, asset_serial text, acquisition_date date,
  acquisition_cost numeric(14,2) check (acquisition_cost is null or acquisition_cost >= 0),
  warranty_until date,
  maintenance_interval_days integer check (maintenance_interval_days is null or maintenance_interval_days > 0),
  next_maintenance_at date,
  status text not null default 'active' check (status in ('active','inactive','maintenance','discarded')),
  notes text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists clinic_stock_items_category_idx on public.clinic_stock_items(category,status);
create index if not exists clinic_stock_items_name_idx on public.clinic_stock_items(name);

create table if not exists public.clinic_stock_lots (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.clinic_stock_items(id) on delete restrict,
  lot_code text not null, supplier text, received_at date, expires_at date,
  expiry_policy text not null default 'date' check (expiry_policy in ('date','indefinite','not_informed','not_applicable')),
  quantity_received numeric(14,3) not null default 0 check (quantity_received >= 0),
  quantity_available numeric(14,3) not null default 0 check (quantity_available >= 0),
  storage_location text, notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(item_id,lot_code),
  check ((expiry_policy <> 'date') or expires_at is not null)
);
create index if not exists clinic_stock_lots_item_idx on public.clinic_stock_lots(item_id);
create index if not exists clinic_stock_lots_expiry_idx on public.clinic_stock_lots(expires_at) where expires_at is not null;

create table if not exists public.clinic_stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.clinic_stock_items(id) on delete restrict,
  lot_id uuid references public.clinic_stock_lots(id) on delete restrict,
  movement_type text not null check (movement_type in ('entry','consumption','distribution','loss','discard','adjustment_in','adjustment_out')),
  quantity numeric(14,3) not null check (quantity > 0), unit text not null,
  destination text, reason text not null check (char_length(trim(reason)) between 2 and 500),
  movement_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists clinic_stock_movements_item_date_idx on public.clinic_stock_movements(item_id,movement_at desc);
create index if not exists clinic_stock_movements_lot_idx on public.clinic_stock_movements(lot_id);

create table if not exists public.clinic_sterilization_cycles (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.clinic_stock_items(id) on delete restrict,
  cycle_number integer not null check (cycle_number > 0),
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  method text not null, sterilized_at timestamptz not null, responsible text not null,
  equipment_used text, indicator_result text check (indicator_result in ('approved','rejected','not_recorded')),
  next_sterilization_due date,
  status text not null default 'released' check (status in ('released','quarantine','rejected','expired')),
  notes text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), unique(item_id,cycle_number)
);
create index if not exists clinic_sterilization_item_date_idx on public.clinic_sterilization_cycles(item_id,sterilized_at desc);

create table if not exists public.clinic_equipment_maintenance (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.clinic_stock_items(id) on delete restrict,
  maintenance_type text not null check (maintenance_type in ('preventive','corrective','calibration','inspection','other')),
  performed_at date not null, next_due_at date, provider text,
  cost numeric(14,2) check (cost is null or cost >= 0),
  description text not null, status text not null default 'completed' check (status in ('scheduled','completed','pending','cancelled')),
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists clinic_equipment_maintenance_item_date_idx on public.clinic_equipment_maintenance(item_id,performed_at desc);

create or replace function public.clinic_stock_set_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin new.updated_at=now(); return new; end; $$;

create or replace function public.clinic_stock_apply_movement()
returns trigger language plpgsql security invoker set search_path=public as $$
declare v_item public.clinic_stock_items%rowtype; v_lot public.clinic_stock_lots%rowtype; v_in boolean; v_out boolean;
begin
  select * into v_item from public.clinic_stock_items where id=new.item_id and status='active' for update;
  if not found then raise exception 'Item não encontrado ou inativo.'; end if;
  if lower(v_item.stock_unit) <> lower(new.unit) then raise exception 'Unidade da movimentação diferente da unidade cadastrada.'; end if;
  v_in := new.movement_type in ('entry','adjustment_in');
  v_out := new.movement_type in ('consumption','distribution','loss','discard','adjustment_out');
  if new.lot_id is not null then
    select * into v_lot from public.clinic_stock_lots where id=new.lot_id and item_id=new.item_id for update;
    if not found then raise exception 'Lote não pertence ao item selecionado.'; end if;
    if v_out and v_lot.expires_at is not null and v_lot.expires_at < current_date then raise exception 'Lote vencido: movimentação de saída bloqueada.'; end if;
    if v_out and v_lot.quantity_available < new.quantity then raise exception 'Saldo insuficiente no lote selecionado.'; end if;
    update public.clinic_stock_lots set quantity_available=case when v_in then quantity_available+new.quantity else quantity_available-new.quantity end where id=new.lot_id;
  end if;
  if v_out and v_item.stock_quantity < new.quantity then raise exception 'Saldo central insuficiente.'; end if;
  update public.clinic_stock_items set stock_quantity=case when v_in then stock_quantity+new.quantity else stock_quantity-new.quantity end where id=new.item_id;
  return new;
end; $$;
drop trigger if exists clinic_stock_movement_apply on public.clinic_stock_movements;
create trigger clinic_stock_movement_apply before insert on public.clinic_stock_movements for each row execute function public.clinic_stock_apply_movement();

do $$
declare t text;
begin
 foreach t in array array['clinic_stock_items','clinic_stock_lots','clinic_stock_movements','clinic_sterilization_cycles','clinic_equipment_maintenance'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('drop policy if exists %I on public.%I',t||'_admin_only',t);
   execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t||'_admin_only',t);
   execute format('revoke all privileges on table public.%I from anon, public, authenticated',t);
   execute format('grant select,insert,update,delete on table public.%I to authenticated',t);
 end loop;
end $$;

drop trigger if exists clinic_stock_items_updated_at on public.clinic_stock_items;
create trigger clinic_stock_items_updated_at before update on public.clinic_stock_items for each row execute function public.clinic_stock_set_updated_at();
drop trigger if exists clinic_stock_lots_updated_at on public.clinic_stock_lots;
create trigger clinic_stock_lots_updated_at before update on public.clinic_stock_lots for each row execute function public.clinic_stock_set_updated_at();
