-- Salva respostas da anamnese online em rascunho, sem exigir assinatura ou envio final.
-- A gravação é feita por RPC SECURITY DEFINER, sempre limitada ao paciente autenticado
-- e a uma versão ainda em estado draft.

create or replace function public.protect_anamnesis_history()
returns trigger
language plpgsql
set search_path = public
as $function$
declare
  v_version_status text;
  v_version_id uuid;
begin
  if tg_table_name = 'anamnesis_responses' and auth.uid() is not null then
    v_version_id := case when tg_op = 'DELETE' then old.anamnesis_version_id else new.anamnesis_version_id end;
    select status into v_version_status
    from public.anamnesis_versions
    where id = v_version_id;

    if v_version_status = 'draft'
       and (public.is_admin() or current_setting('app.allow_anamnesis_draft_write', true) = 'on') then
      if tg_op = 'DELETE' then return old; end if;
      return new;
    end if;
  end if;

  raise exception 'Registro histórico imutável: %', tg_table_name;
end;
$function$;

create or replace function public.save_anamnesis_draft(
  p_version_id uuid,
  p_responses jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid := auth.uid();
  v_patient_id uuid;
  v_type_id uuid;
  v_status text;
  v_invalid integer;
  v_total integer;
begin
  if v_uid is null then raise exception 'Não autenticado'; end if;
  if p_version_id is null or jsonb_typeof(coalesce(p_responses, '[]'::jsonb)) <> 'array' then
    raise exception 'Dados da anamnese inválidos';
  end if;

  select av.patient_id, av.anamnesis_type_id, av.status
    into v_patient_id, v_type_id, v_status
  from public.anamnesis_versions av
  join public.patients p on p.id = av.patient_id
  where av.id = p_version_id and p.user_id = v_uid
  for update of av;

  if v_patient_id is null then raise exception 'Ficha não encontrada'; end if;
  if v_status <> 'draft' then raise exception 'Esta ficha não está mais aberta para edição'; end if;

  select count(*) into v_total from jsonb_array_elements(p_responses);
  if v_total > 0 then
    select count(*) into v_invalid
    from jsonb_array_elements(p_responses) r
    left join public.question_definitions qd on qd.id = nullif(r->>'question_definition_id','')::uuid
    left join public.anamnesis_questions aq
      on aq.question_definition_id = qd.id
     and aq.anamnesis_type_id = v_type_id
     and aq.active = true
    where qd.id is null
       or aq.id is null
       or not (r ? 'value');

    if v_invalid > 0 then raise exception 'A ficha contém respostas inválidas'; end if;

    if v_total <> (
      select count(distinct (r->>'question_definition_id')::uuid)
      from jsonb_array_elements(p_responses) r
    ) then
      raise exception 'A ficha contém perguntas duplicadas';
    end if;
  end if;

  perform set_config('app.allow_anamnesis_draft_write', 'on', true);

  insert into public.anamnesis_responses (
    anamnesis_version_id, question_definition_id, clinical_concept_id, value, source
  )
  select
    p_version_id,
    (r->>'question_definition_id')::uuid,
    nullif(r->>'clinical_concept_id','')::uuid,
    r->'value',
    coalesce(nullif(r->>'source',''), 'anamnese')
  from jsonb_array_elements(p_responses) r
  on conflict (anamnesis_version_id, question_definition_id)
  do update set
    clinical_concept_id = excluded.clinical_concept_id,
    value = excluded.value,
    source = excluded.source;

  return jsonb_build_object(
    'success', true,
    'version_id', p_version_id,
    'saved_count', v_total,
    'saved_at', now()
  );
end;
$function$;

revoke all on function public.save_anamnesis_draft(uuid, jsonb) from public, anon;
grant execute on function public.save_anamnesis_draft(uuid, jsonb) to authenticated;
