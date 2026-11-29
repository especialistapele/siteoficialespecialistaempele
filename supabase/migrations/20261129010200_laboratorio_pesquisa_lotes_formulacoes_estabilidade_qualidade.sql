-- Expansao do Laboratorio Digital: pesquisa, lotes, formulacoes, estabilidade e qualidade.
-- Todas as estruturas sao aditivas e restritas a administradores.

create table if not exists public.lab_references (
  id uuid primary key default gen_random_uuid(),
  source_type text not null default 'other' check (source_type in ('article','book','paper','monograph','patent','website','other')),
  title text not null check (char_length(trim(title)) between 2 and 300),
  authors text, publication text,
  publication_year integer check (publication_year is null or publication_year between 1500 and 2200),
  doi text, url text, abstract text,
  keywords text[] not null default '{}', notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists lab_references_doi_uidx on public.lab_references(lower(doi)) where doi is not null and trim(doi) <> '';
create index if not exists lab_references_title_idx on public.lab_references using gin (to_tsvector('simple', title || ' ' || coalesce(authors,'') || ' ' || coalesce(publication,'')));

create table if not exists public.lab_experiment_references (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  reference_id uuid not null references public.lab_references(id) on delete restrict,
  relation_note text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), unique (experiment_id, reference_id)
);

create table if not exists public.lab_material_lots (
  id uuid primary key default gen_random_uuid(),
  raw_material_id uuid not null references public.lab_raw_materials(id) on delete restrict,
  lot_code text not null, supplier text, received_at date, harvested_at date, expires_at date,
  quantity_received numeric check (quantity_received is null or quantity_received >= 0),
  quantity_available numeric check (quantity_available is null or quantity_available >= 0),
  unit text not null default 'g', storage_conditions text, certificate_path text,
  status text not null default 'available' check (status in ('available','quarantined','depleted','expired','discarded')),
  notes text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(raw_material_id, lot_code),
  check (expires_at is null or received_at is null or expires_at >= received_at)
);
create index if not exists lab_material_lots_status_idx on public.lab_material_lots(status, expires_at);

create table if not exists public.lab_experiment_lots (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  lot_id uuid not null references public.lab_material_lots(id) on delete restrict,
  quantity_used numeric not null check (quantity_used > 0), unit text not null,
  lot_code_snapshot text not null, material_name_snapshot text not null, notes text,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists lab_experiment_lots_experiment_idx on public.lab_experiment_lots(experiment_id);

create table if not exists public.lab_formulations (
  id uuid primary key default gen_random_uuid(),
  code text not null, name text not null check (char_length(trim(name)) between 2 and 180),
  version integer not null default 1 check (version > 0),
  previous_version_id uuid references public.lab_formulations(id) on delete set null,
  objective text, formulation_type text,
  target_batch_quantity numeric check (target_batch_quantity is null or target_batch_quantity > 0),
  target_batch_unit text default 'g', process_description text, packaging text,
  status text not null default 'draft' check (status in ('draft','in_review','approved','archived')),
  notes text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(code, version)
);
create index if not exists lab_formulations_code_idx on public.lab_formulations(code, version desc);

create table if not exists public.lab_formulation_ingredients (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.lab_formulations(id) on delete cascade,
  raw_material_id uuid references public.lab_raw_materials(id) on delete set null,
  ingredient_name_snapshot text not null, phase text, function text,
  percentage numeric not null check (percentage >= 0 and percentage <= 100),
  quantity numeric check (quantity is null or quantity >= 0),
  unit text not null default '%', sort_order integer not null default 0, notes text,
  created_at timestamptz not null default now()
);
create index if not exists lab_formulation_ingredients_formulation_idx on public.lab_formulation_ingredients(formulation_id, sort_order);

create table if not exists public.lab_stability_studies (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.lab_formulations(id) on delete restrict,
  batch_code text not null,
  study_type text not null default 'accelerated' check (study_type in ('preliminary','accelerated','long_term','photostability','freeze_thaw','other')),
  start_date date not null, evaluation_days integer[] not null default array[0,7,14,30,60,90],
  storage_condition text, packaging text, protocol text, acceptance_criteria text,
  status text not null default 'planned' check (status in ('planned','ongoing','completed','interrupted')),
  conclusion text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(formulation_id, batch_code), check (cardinality(evaluation_days) between 1 and 20)
);
create index if not exists lab_stability_studies_status_idx on public.lab_stability_studies(status, start_date);

create table if not exists public.lab_stability_points (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.lab_stability_studies(id) on delete cascade,
  day_number integer not null check (day_number >= 0), due_date date not null,
  appearance text, color text, odor text, texture text,
  ph numeric check (ph is null or ph between 0 and 14),
  viscosity numeric, density numeric, mass_variation_percent numeric, notes text,
  status text not null default 'pending' check (status in ('pending','completed','skipped')),
  evaluated_at timestamptz, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(study_id, day_number)
);
create index if not exists lab_stability_points_due_idx on public.lab_stability_points(due_date,status);

create table if not exists public.lab_quality_checks (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid references public.lab_experiments(id) on delete cascade,
  formulation_id uuid references public.lab_formulations(id) on delete cascade,
  lot_id uuid references public.lab_material_lots(id) on delete cascade,
  check_type text not null, parameter text not null, result_value text, unit text,
  acceptance_criteria text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','not_applicable')),
  checked_at timestamptz, notes text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (num_nonnulls(experiment_id, formulation_id, lot_id) = 1)
);
create index if not exists lab_quality_checks_experiment_idx on public.lab_quality_checks(experiment_id, created_at desc);
create index if not exists lab_quality_checks_formulation_idx on public.lab_quality_checks(formulation_id, created_at desc);
create index if not exists lab_quality_checks_lot_idx on public.lab_quality_checks(lot_id, created_at desc);

create or replace function public.lab_schedule_stability_points()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if tg_op = 'INSERT' or old.start_date is distinct from new.start_date or old.evaluation_days is distinct from new.evaluation_days then
    insert into public.lab_stability_points(study_id, day_number, due_date)
    select new.id, d, new.start_date + d from unnest(new.evaluation_days) as d
    on conflict(study_id, day_number)
    do update set due_date = excluded.due_date, status = 'pending', evaluated_at = null;
  end if;
  return null;
end;
$$;
drop trigger if exists lab_stability_schedule_points on public.lab_stability_studies;
create trigger lab_stability_schedule_points after insert or update of start_date, evaluation_days
on public.lab_stability_studies for each row execute function public.lab_schedule_stability_points();

do $$
declare t text;
begin
  foreach t in array array['lab_references','lab_material_lots','lab_formulations','lab_stability_studies','lab_stability_points','lab_quality_checks'] loop
    execute format('drop trigger if exists %I on public.%I',t||'_updated_at',t);
    execute format('create trigger %I before update on public.%I for each row execute function public.lab_set_updated_at()',t||'_updated_at',t);
  end loop;
  foreach t in array array['lab_references','lab_experiment_references','lab_material_lots','lab_experiment_lots','lab_formulations','lab_formulation_ingredients','lab_stability_studies','lab_stability_points','lab_quality_checks'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists %I on public.%I',t||'_admin_only',t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t||'_admin_only',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.lab_write_audit_log()',t||'_audit',t);
  end loop;
end $$;
