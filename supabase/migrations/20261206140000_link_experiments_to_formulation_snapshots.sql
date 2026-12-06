-- Link a laboratory experiment to the exact formulation version used.
-- The immutable JSON snapshot preserves the execution dosimetry even if a later
-- formulation version is created or the source formulation is archived.

alter table public.lab_experiments
  add column if not exists formulation_id uuid references public.lab_formulations(id) on delete set null,
  add column if not exists formulation_version integer,
  add column if not exists formulation_snapshot jsonb not null default '{}'::jsonb;

create index if not exists lab_experiments_formulation_id_idx
  on public.lab_experiments(formulation_id);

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
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Acesso administrativo obrigatório.';
  end if;

  -- The existing transactional routine creates the experiment, validates stock,
  -- consumes valid lots in FEFO order, and records movements and lot traceability.
  v_result := public.lab_create_experiment_with_materials_base(p_experiment, p_materials);
  v_id := (v_result->>'id')::uuid;

  update public.lab_experiments
     set planned_rest_days = coalesce(nullif(p_experiment->>'planned_rest_days','')::integer, 7),
         olfactory_analysis_days = coalesce(
           array(select distinct jsonb_array_elements_text(p_experiment->'olfactory_analysis_days')::integer order by 1),
           array[7,14,21]::integer[]
         ),
         evaluation_alert_days_before = coalesce(nullif(p_experiment->>'evaluation_alert_days_before','')::integer, 3),
         formulation_id = nullif(p_experiment->>'formulation_id','')::uuid,
         formulation_version = nullif(p_experiment->>'formulation_version','')::integer,
         formulation_snapshot = coalesce(p_experiment->'formulation_snapshot','{}'::jsonb)
   where id = v_id;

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
