-- Prevent accidental second conversion of the same physical batch and keep analysis types extensible.
alter table public.lab_formulation_assessments
  drop constraint if exists lab_formulation_assessments_analysis_type_check;
alter table public.lab_formulation_assessments
  add constraint lab_formulation_assessments_analysis_type_check
  check (analysis_type ~ '^[a-z][a-z0-9_]{1,63}$');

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

  v_batch_id := nullif(p_experiment->>'formulation_batch_id','')::uuid;
  if v_batch_id is not null and exists (
    select 1 from public.lab_formulation_batches
    where id = v_batch_id and experiment_id is not null
  ) then
    raise exception 'Este lote já foi transformado em experimento. Abra o experimento vinculado ou crie um novo lote para uma nova execução.';
  end if;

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
