-- Laboratório Digital — núcleo de documentação experimental.
-- Estruturas novas e isoladas: não altera tabelas de agenda, pacientes ou tratamentos.

create table if not exists public.lab_raw_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 180),
  botanical_name text, common_names text, plant_part text, origin text,
  supplier text, lot_number text, harvest_date date, received_date date,
  storage_conditions text, notes text, active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.lab_experiments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null check (char_length(trim(title)) between 2 and 180),
  objective text, hypothesis text, extraction_method text, solvent text,
  solvent_concentration numeric check (solvent_concentration is null or solvent_concentration between 0 and 100),
  solvent_volume numeric check (solvent_volume is null or solvent_volume >= 0),
  solvent_volume_unit text, plant_mass numeric check (plant_mass is null or plant_mass >= 0),
  plant_mass_unit text, plant_solvent_ratio text,
  maceration_start_at timestamptz,
  planned_maceration_days integer check (planned_maceration_days is null or planned_maceration_days > 0),
  maceration_conditions text, agitation_schedule text, filtration_at timestamptz,
  rest_started_at timestamptz,
  status text not null default 'draft' check (status in ('draft','macerating','filtered','resting','completed','archived')),
  appearance_initial text, odor_initial text, color_initial text,
  temperature_c numeric, ph_initial numeric check (ph_initial is null or ph_initial between 0 and 14),
  yield_amount numeric check (yield_amount is null or yield_amount >= 0), yield_unit text,
  conclusion text, next_steps text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.lab_experiment_materials (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  raw_material_id uuid references public.lab_raw_materials(id) on delete set null,
  material_name_snapshot text not null, quantity numeric not null check (quantity > 0),
  unit text not null, plant_part_snapshot text, notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.lab_events (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  event_type text not null check (event_type in ('created','maceration_started','agitation','temperature_check','ph_check','filtration','rest_started','evaluation_due','status_change','other')),
  occurred_at timestamptz not null default now(), title text not null, description text,
  measurements jsonb not null default '{}'::jsonb check (jsonb_typeof(measurements) = 'object'),
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);

create table if not exists public.lab_evaluations (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  day_after_filtration integer not null check (day_after_filtration in (7,14,21)),
  due_date date not null, evaluated_at timestamptz,
  appearance text, color text, odor text, texture text,
  ph numeric check (ph is null or ph between 0 and 14), density numeric, notes text,
  status text not null default 'pending' check (status in ('pending','completed','skipped')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (experiment_id, day_after_filtration)
);

create table if not exists public.lab_evaluation_photos (
  id uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null references public.lab_evaluations(id) on delete cascade,
  storage_path text not null, caption text, taken_at timestamptz,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);

create table if not exists public.lab_diary_entries (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  entry_at timestamptz not null default now(),
  entry_type text not null default 'observation' check (entry_type in ('observation','procedure','measurement','decision','issue')),
  title text not null, content text not null,
  measurements jsonb not null default '{}'::jsonb check (jsonb_typeof(measurements) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.lab_audit_log (
  id bigint generated always as identity primary key,
  table_name text not null, record_id uuid not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data jsonb, new_data jsonb, changed_by uuid, changed_at timestamptz not null default now()
);

create index if not exists lab_experiments_status_idx on public.lab_experiments(status);
create index if not exists lab_experiments_created_at_idx on public.lab_experiments(created_at desc);
create index if not exists lab_materials_name_idx on public.lab_raw_materials(name);
create index if not exists lab_events_experiment_date_idx on public.lab_events(experiment_id, occurred_at desc);
create index if not exists lab_evaluations_due_idx on public.lab_evaluations(due_date, status);
create index if not exists lab_diary_experiment_date_idx on public.lab_diary_entries(experiment_id, entry_at desc);

create or replace function public.lab_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;

create or replace function public.lab_schedule_evaluations_after_filtration()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.filtration_at is not null and (tg_op = 'INSERT' or old.filtration_at is distinct from new.filtration_at) then
    update public.lab_experiments
       set rest_started_at = new.filtration_at,
           status = case when status = 'archived' then status else 'resting' end
     where id = new.id;
    insert into public.lab_evaluations (experiment_id, day_after_filtration, due_date)
    values
      (new.id, 7, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 7),
      (new.id, 14, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 14),
      (new.id, 21, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 21)
    on conflict (experiment_id, day_after_filtration)
    do update set due_date = excluded.due_date, status = 'pending', evaluated_at = null;
  end if;
  return null;
end;
$$;

create or replace function public.lab_write_audit_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if tg_op = 'DELETE' then
    v_id := (to_jsonb(old)->>'id')::uuid;
    insert into public.lab_audit_log(table_name,record_id,action,old_data,changed_by)
    values (tg_table_name,v_id,tg_op,to_jsonb(old),auth.uid());
    return old;
  elsif tg_op = 'UPDATE' then
    v_id := (to_jsonb(new)->>'id')::uuid;
    insert into public.lab_audit_log(table_name,record_id,action,old_data,new_data,changed_by)
    values (tg_table_name,v_id,tg_op,to_jsonb(old),to_jsonb(new),auth.uid());
    return new;
  else
    v_id := (to_jsonb(new)->>'id')::uuid;
    insert into public.lab_audit_log(table_name,record_id,action,new_data,changed_by)
    values (tg_table_name,v_id,tg_op,to_jsonb(new),auth.uid());
    return new;
  end if;
end;
$$;

drop trigger if exists lab_experiments_schedule_evaluations on public.lab_experiments;
create trigger lab_experiments_schedule_evaluations
after insert or update of filtration_at on public.lab_experiments
for each row execute function public.lab_schedule_evaluations_after_filtration();

do $$
declare t text;
begin
  foreach t in array array['lab_raw_materials','lab_experiments','lab_evaluations','lab_diary_entries'] loop
    execute format('drop trigger if exists %I on public.%I',t||'_updated_at',t);
    execute format('create trigger %I before update on public.%I for each row execute function public.lab_set_updated_at()',t||'_updated_at',t);
  end loop;
  foreach t in array array['lab_raw_materials','lab_experiments','lab_experiment_materials','lab_events','lab_evaluations','lab_evaluation_photos','lab_diary_entries'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists %I on public.%I',t||'_admin_only',t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t||'_admin_only',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.lab_write_audit_log()',t||'_audit',t);
  end loop;
end $$;

alter table public.lab_audit_log enable row level security;
drop policy if exists lab_audit_log_admin_read on public.lab_audit_log;
create policy lab_audit_log_admin_read on public.lab_audit_log for select to authenticated using (public.is_admin());
grant select on public.lab_audit_log to authenticated;
revoke insert,update,delete on public.lab_audit_log from anon,authenticated;

do $$
begin
  if not exists (select 1 from storage.buckets where id='laboratorio-digital') then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('laboratorio-digital','laboratorio-digital',false,12582912,array['image/jpeg','image/png','image/webp','application/pdf']);
  end if;
end $$;
drop policy if exists laboratorio_digital_admin_manage on storage.objects;
create policy laboratorio_digital_admin_manage on storage.objects for all to authenticated
using (bucket_id='laboratorio-digital' and public.is_admin())
with check (bucket_id='laboratorio-digital' and public.is_admin());
