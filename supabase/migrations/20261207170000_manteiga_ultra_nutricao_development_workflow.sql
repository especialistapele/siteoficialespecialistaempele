-- Desenvolvimento rastreável da Manteiga Ultra Nutrição — Cupuaçu + Laranja.
alter table public.lab_formulations
  add column if not exists development_plan jsonb not null default '{}'::jsonb;

alter table public.lab_experiments
  add column if not exists formulation_development_plan jsonb not null default '{}'::jsonb,
  add column if not exists formulation_batch_id uuid;

create table if not exists public.lab_formulation_batches (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references public.lab_formulations(id) on delete restrict,
  experiment_id uuid references public.lab_experiments(id) on delete set null,
  batch_code text,
  planned_quantity numeric not null check (planned_quantity > 0),
  planned_unit text not null default 'g',
  manufacture_date date,
  expiry_date date,
  maturation_days integer not null default 15 check (maturation_days between 1 and 365),
  maturation_started_at date,
  first_evaluation_due date,
  status text not null default 'planned' check (status in ('planned','maturing','evaluation_due','evaluated','filled','cancelled')),
  produced_quantity numeric,
  produced_unit text,
  filled_count integer,
  unit_weight numeric,
  unit_weight_unit text default 'g',
  losses numeric,
  losses_unit text default 'g',
  filling_date date,
  manufacture_responsible text,
  evaluation_responsible text,
  filling_responsible text,
  storage_conditions text,
  notes text,
  acquisition_costs jsonb not null default '{}'::jsonb,
  direct_costs jsonb not null default '{}'::jsonb,
  commercial_plan jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lab_formulation_batches_formulation_idx on public.lab_formulation_batches(formulation_id, created_at desc);
create index if not exists lab_formulation_batches_experiment_idx on public.lab_formulation_batches(experiment_id);

alter table public.lab_experiments
  drop constraint if exists lab_experiments_formulation_batch_id_fkey;
alter table public.lab_experiments
  add constraint lab_experiments_formulation_batch_id_fkey
  foreign key (formulation_batch_id) references public.lab_formulation_batches(id) on delete set null;

create table if not exists public.lab_formulation_assessments (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid references public.lab_formulations(id) on delete restrict,
  experiment_id uuid references public.lab_experiments(id) on delete cascade,
  batch_id uuid not null references public.lab_formulation_batches(id) on delete restrict,
  analysis_type text not null check (analysis_type in ('visual_homogeneity','olfactory')),
  due_date date,
  evaluated_at timestamptz,
  status text not null default 'pending' check (status in ('pending','completed','not_evaluated')),
  responsible text,
  elapsed_days integer,
  results jsonb not null default '{}'::jsonb,
  notes text,
  photo_paths text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(formulation_id, experiment_id) = 1)
);
create index if not exists lab_formulation_assessments_formulation_idx on public.lab_formulation_assessments(formulation_id, batch_id, created_at desc);
create index if not exists lab_formulation_assessments_experiment_idx on public.lab_formulation_assessments(experiment_id, batch_id, created_at desc);

create table if not exists public.lab_formulation_fillings (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid references public.lab_formulations(id) on delete restrict,
  experiment_id uuid references public.lab_experiments(id) on delete cascade,
  batch_id uuid not null references public.lab_formulation_batches(id) on delete restrict,
  filling_date date,
  total_mass_available numeric,
  filled_count integer,
  unit_weight numeric,
  unit_weight_unit text not null default 'g',
  losses numeric,
  losses_unit text not null default 'g',
  observations text,
  responsible text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(formulation_id, experiment_id) = 1)
);
create index if not exists lab_formulation_fillings_batch_idx on public.lab_formulation_fillings(batch_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['lab_formulation_batches','lab_formulation_assessments','lab_formulation_fillings'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists %I on public.%I',t||'_admin_only',t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t||'_admin_only',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop trigger if exists %I on public.%I',t||'_updated_at',t);
    if t <> 'lab_formulation_fillings' then
      execute format('create trigger %I before update on public.%I for each row execute function public.lab_set_updated_at()',t||'_updated_at',t);
    end if;
    execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.lab_write_audit_log()',t||'_audit',t);
  end loop;
end $$;

-- Extend the existing transactional conversion, retaining FEFO stock consumption.
create or replace function public.lab_create_experiment_with_materials(
  p_experiment jsonb,
  p_materials jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $function$
declare
  v_result jsonb;
  v_id uuid;
  v_batch_id uuid;
  v_template jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Acesso administrativo obrigatório.';
  end if;

  v_result := public.lab_create_experiment_with_materials_base(p_experiment, p_materials);
  v_id := (v_result->>'id')::uuid;
  v_batch_id := nullif(p_experiment->>'formulation_batch_id','')::uuid;

  update public.lab_experiments
     set planned_rest_days = coalesce(nullif(p_experiment->>'planned_rest_days','')::integer, 7),
         olfactory_analysis_days = coalesce(
           array(select distinct jsonb_array_elements_text(p_experiment->'olfactory_analysis_days')::integer order by 1),
           array[7,14,21]::integer[]
         ),
         evaluation_alert_days_before = coalesce(nullif(p_experiment->>'evaluation_alert_days_before','')::integer, 3),
         formulation_id = nullif(p_experiment->>'formulation_id','')::uuid,
         formulation_version = nullif(p_experiment->>'formulation_version','')::integer,
         formulation_snapshot = coalesce(p_experiment->'formulation_snapshot','{}'::jsonb),
         formulation_development_plan = coalesce(p_experiment->'formulation_development_plan','{}'::jsonb),
         formulation_batch_id = v_batch_id
   where id = v_id;

  if v_batch_id is not null then
    update public.lab_formulation_batches set experiment_id = v_id where id = v_batch_id;
    update public.lab_formulation_assessments
       set formulation_id = null, experiment_id = v_id
     where batch_id = v_batch_id and formulation_id = nullif(p_experiment->>'formulation_id','')::uuid;
    for v_template in
      select value from jsonb_array_elements(coalesce(p_experiment->'formulation_development_plan'->'analysis_templates','[]'::jsonb))
    loop
      if not exists (
        select 1 from public.lab_formulation_assessments a
        where a.experiment_id = v_id and a.batch_id = v_batch_id
          and a.analysis_type = v_template->>'analysis_type'
      ) then
        insert into public.lab_formulation_assessments(
          experiment_id,batch_id,analysis_type,due_date,status,created_by
        )
        select v_id,v_batch_id,v_template->>'analysis_type',
          case when b.maturation_started_at is null then null else b.maturation_started_at + b.maturation_days end,
          'pending',auth.uid()
        from public.lab_formulation_batches b where b.id = v_batch_id;
      end if;
    end loop;
  end if;

  if exists (
    select 1 from public.lab_experiments
    where id=v_id
      and (cardinality(olfactory_analysis_days)=0
        or olfactory_analysis_days[1] < planned_rest_days)
  ) then
    raise exception 'A primeira análise olfativa deve ocorrer após o período de repouso configurado.';
  end if;

  return v_result;
end;
$function$;

-- Seed the reference formula and its planned 400 g first batch exactly once.
with f as (
  insert into public.lab_formulations(
    code,name,version,objective,formulation_type,target_batch_quantity,target_batch_unit,
    process_description,packaging,status,notes,development_plan,created_by
  )
  select
    'FORM-MUNCL-20261207',
    'Manteiga Ultra Nutrição — Cupuaçu + Laranja',
    1,
    'Cuidado corporal de áreas com ressecamento intenso, especialmente mãos, pés, cotovelos e calcanhares.',
    'Cosmético corporal / Manteiga nutritiva',
    40,'g',
    'Preparação anidra. Repouso inicial de 15 dias em recipiente adequado, fechado e identificado, sob condições controladas. Primeira abertura para avaliação visual, homogeneização e avaliação olfativa. Sem filtração. Envase após as verificações e decisão técnica.',
    'Pote de 40 g',
    'in_review',
    'Produto artesanal. Responsável: Danielle Brito. Site: www.especialistaempele.com.br/produtos.html. SAC: (21) 99219-7518. Status de desenvolvimento/avaliação; não aprovado automaticamente para comercialização.',
    jsonb_build_object(
      'process',jsonb_build_object('type','anhydrous_maturation','maturation_days',15,'filtration',false,'initial_batch_quantity',400,'initial_batch_unit','g','planned_units',10,'unit_weight',40,'unit_weight_unit','g'),
      'analysis_templates',jsonb_build_array(
        jsonb_build_object('analysis_type','visual_homogeneity','title','Análise 01 — Avaliação Visual e Homogeneização'),
        jsonb_build_object('analysis_type','olfactory','title','Análise 02 — Avaliação Olfativa')
      ),
      'acquisition',jsonb_build_object('total_brl',182.79,'items',jsonb_build_array(
        jsonb_build_object('name','Manteiga de cupuaçu','quantity','500 g','cost_brl',39.95),
        jsonb_build_object('name','Óleo de amêndoas doces','quantity','120 ml','cost_brl',20.95),
        jsonb_build_object('name','Óleo de babosa','quantity','100 ml','cost_brl',39.90),
        jsonb_build_object('name','Óleo essencial de laranja','quantity','2 × 10 ml','cost_brl',22.00),
        jsonb_build_object('name','Potes de 40 g','quantity','40 unidades','cost_brl',59.99)
      )),
      'direct_costs',jsonb_build_object('per_unit_brl',7.86,'lot_10_units_brl',78.62,'items',jsonb_build_array(
        jsonb_build_object('name','Manteiga de cupuaçu','cost_brl',2.08),
        jsonb_build_object('name','Óleo de amêndoas doces','cost_brl',1.52),
        jsonb_build_object('name','Óleo de babosa','cost_brl',2.51),
        jsonb_build_object('name','Óleo essencial de laranja','cost_brl',0.25),
        jsonb_build_object('name','Pote de 40 g','cost_brl',1.50)
      )),
      'commercial',jsonb_build_object('sale_price_brl',49.90,'partner_commission_percent',20,'partner_commission_brl',9.98,'manufacturer_net_brl',39.92,'estimated_profit_per_unit_brl',32.06,'estimated_return_percent',408,'projection_10',jsonb_build_object('revenue_brl',499,'commission_brl',99.80,'net_brl',399.20,'direct_cost_brl',78.62,'profit_brl',320.58)),
      'volume_references',jsonb_build_object('almonds_ml',8.7,'aloe_ml',6.3,'orange_essential_oil_drops',4,'batch_almonds_ml',87,'batch_aloe_ml',63,'batch_orange_essential_oil_drops',40),
      'commercial_identity',jsonb_build_object('product_type','Produto artesanal','responsible','Danielle Brito','website','https://www.especialistaempele.com.br/produtos.html','sac','(21) 99219-7518')
    ),
    null
  where not exists(select 1 from public.lab_formulations where code='FORM-MUNCL-20261207' and version=1)
  returning id
), target as (
  select id from f
  union all
  select id from public.lab_formulations where code='FORM-MUNCL-20261207' and version=1
  limit 1
)
insert into public.lab_formulation_ingredients(
  formulation_id,ingredient_name_snapshot,percentage,quantity,unit,phase,function,sort_order
)
select target.id,src.name,src.pct,src.qty,'g','Anidra',src.role,src.ord
from target
cross join (values
 ('Manteiga de cupuaçu',65.0,26.0,'Base nutritiva',1),
 ('Óleo de amêndoas doces',20.0,8.0,'Emoliente',2),
 ('Óleo de babosa',14.5,5.8,'Componente oleoso',3),
 ('Óleo essencial de laranja',0.5,0.2,'Componente aromático',4)
) as src(name,pct,qty,role,ord)
where not exists(select 1 from public.lab_formulation_ingredients i where i.formulation_id=target.id);

insert into public.lab_formulation_batches(
  formulation_id,batch_code,planned_quantity,planned_unit,maturation_days,status,
  acquisition_costs,direct_costs,commercial_plan,notes
)
select f.id,null,400,'g',15,'planned',
  f.development_plan->'acquisition',
  f.development_plan->'direct_costs',
  f.development_plan->'commercial',
  'Primeiro lote planejado: 10 potes nominais de 40 g. Data de fabricação, lote e início da maturação permanecem vazios para preenchimento real.'
from public.lab_formulations f
where f.code='FORM-MUNCL-20261207' and f.version=1
  and not exists(select 1 from public.lab_formulation_batches b where b.formulation_id=f.id);

