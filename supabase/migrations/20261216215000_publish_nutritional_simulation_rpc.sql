create or replace function public.publish_nutritional_simulation(p_simulation_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  sim public.nutritional_simulations%rowtype;
  recommendation_id uuid;
  next_version integer;
  snapshot jsonb;
  ingredient_snapshot jsonb;
  image_path_value text;
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.';
  end if;

  select * into sim
  from public.nutritional_simulations
  where id = p_simulation_id
  for update;

  if not found then
    raise exception 'Simulação não encontrada.';
  end if;
  if sim.status <> 'approved' then
    raise exception 'A simulação precisa estar aprovada por nutricionista habilitado.';
  end if;
  if nullif(btrim(sim.validated_by_name),'') is null or nullif(btrim(sim.validated_by_registration),'') is null then
    raise exception 'A validação profissional com registro CRN é obrigatória.';
  end if;
  if not exists (
    select 1
    from jsonb_each(coalesce(sim.calculation_result->'totals','{}'::jsonb)) as n(key,value)
    where n.value <> 'null'::jsonb
  ) then
    raise exception 'Não há dados nutricionais suficientes para publicar.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'name',i.ingredient_name_snapshot,
      'quantity',case when i.quantity is not null and nullif(i.unit,'') is not null
        then i.quantity::text || ' ' || i.unit
        else i.raw_quantity end,
      'sort_order',i.sort_order,
      'ingredient_id',i.ingredient_id,
      'source_snapshot',i.source_snapshot
    ) order by i.sort_order
  ),'[]'::jsonb)
  into ingredient_snapshot
  from public.nutritional_simulation_items i
  where i.simulation_id = sim.id;

  image_path_value := nullif(sim.source_recipe_snapshot->>'image_path','');
  snapshot := jsonb_build_object(
    'title',sim.title,
    'content_type','recipe',
    'category_id',sim.category_id,
    'description',sim.description,
    'preparation_method',sim.preparation_method,
    'educational_purpose','Composição nutricional calculada no Laboratório Nutricional. Consulte as fontes e a versão dos dados.',
    'suggested_consumption','',
    'precautions',coalesce((
      select string_agg(a.message,E'\n' order by a.created_at)
      from public.nutritional_simulation_alerts a
      where a.simulation_id=sim.id
    ),''),
    'notes',sim.notes,
    'image_path',image_path_value,
    'ingredients',ingredient_snapshot,
    'calculation_result',sim.calculation_result,
    'sources',sim.ingredient_sources_snapshot,
    'simulation_id',sim.id,
    'version_no',sim.version_no,
    'validated_by_name',sim.validated_by_name,
    'validated_by_registration',sim.validated_by_registration
  );

  recommendation_id := sim.source_recommendation_id;
  if recommendation_id is not null then
    select coalesce(current_version_no,1)
    into next_version
    from public.nutritional_recommendations
    where id = recommendation_id
    for update;
    if not found then
      raise exception 'A receita original vinculada não foi encontrada.';
    end if;
    next_version := next_version + 1;

    update public.nutritional_recommendation_versions
    set status='superseded'
    where nutritional_recommendation_versions.recommendation_id=recommendation_id
      and status='published';

    update public.nutritional_recommendations
    set title=sim.title,
        category_id=sim.category_id,
        description=sim.description,
        preparation_method=sim.preparation_method,
        educational_purpose='Composição nutricional calculada no Laboratório Nutricional. Consulte as fontes e a versão dos dados.',
        precautions=coalesce(snapshot->>'precautions',''),
        notes=sim.notes,
        image_path=coalesce(image_path_value,image_path),
        status='published',
        current_version_no=next_version,
        updated_at=now()
    where id=recommendation_id;

    insert into public.nutritional_recommendation_versions
      (recommendation_id,version_no,snapshot,status,source_simulation_id,validated_by_name,validated_by_registration,approved_at,created_by)
    values
      (recommendation_id,next_version,snapshot,'published',sim.id,sim.validated_by_name,sim.validated_by_registration,sim.approved_at,auth.uid());

    delete from public.nutritional_recommendation_ingredients
    where nutritional_recommendation_ingredients.recommendation_id=recommendation_id;
  else
    insert into public.nutritional_recommendations
      (content_type,category_id,title,description,educational_purpose,preparation_method,precautions,notes,image_path,status,created_by,current_version_no)
    values
      ('recipe',sim.category_id,sim.title,sim.description,
       'Composição nutricional calculada no Laboratório Nutricional. Consulte as fontes e a versão dos dados.',
       sim.preparation_method,coalesce(snapshot->>'precautions',''),sim.notes,image_path_value,'published',auth.uid(),1)
    returning id into recommendation_id;
    next_version := 1;

    insert into public.nutritional_recommendation_versions
      (recommendation_id,version_no,snapshot,status,source_simulation_id,validated_by_name,validated_by_registration,approved_at,created_by)
    values
      (recommendation_id,1,snapshot,'published',sim.id,sim.validated_by_name,sim.validated_by_registration,sim.approved_at,auth.uid());
  end if;

  insert into public.nutritional_recommendation_ingredients
    (recommendation_id,name,quantity,sort_order)
  select
    recommendation_id,
    i.ingredient_name_snapshot,
    case when i.quantity is not null and nullif(i.unit,'') is not null
      then i.quantity::text || ' ' || i.unit
      else i.raw_quantity end,
    i.sort_order
  from public.nutritional_simulation_items i
  where i.simulation_id=sim.id
  order by i.sort_order;

  update public.nutritional_simulations
  set status='published',published_version_id=recommendation_id,updated_at=now()
  where id=sim.id;

  insert into public.nutritional_simulation_history(simulation_id,action,changes,created_by)
  values(sim.id,'published',jsonb_build_object('recommendation_id',recommendation_id,'version_no',next_version,'status','published'),auth.uid());

  return recommendation_id;
end;
$$;

revoke all on function public.publish_nutritional_simulation(uuid) from public, anon;
grant execute on function public.publish_nutritional_simulation(uuid) to authenticated;