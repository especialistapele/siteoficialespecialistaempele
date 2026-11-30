alter table public.lab_experiment_materials
  add column if not exists is_primary boolean not null default false;

create or replace function public.lab_create_experiment_with_materials(
  p_experiment jsonb,
  p_materials jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $function$
declare
  v_user uuid := auth.uid();
  v_experiment public.lab_experiments%rowtype;
  v_material public.lab_raw_materials%rowtype;
  v_item jsonb;
  v_lot record;
  v_material_id uuid;
  v_quantity numeric;
  v_unit text;
  v_remaining numeric;
  v_take numeric;
  v_has_lots boolean;
  v_count integer := 0;
  v_primary_count integer := 0;
  v_seen uuid[] := array[]::uuid[];
  v_material_summary jsonb := '[]'::jsonb;
begin
  if v_user is null or not public.is_admin() then
    raise exception 'Acesso administrativo obrigatório.';
  end if;
  if p_experiment is null or coalesce(trim(p_experiment->>'title'),'') = '' then
    raise exception 'Informe o nome do experimento.';
  end if;
  if p_materials is null or jsonb_typeof(p_materials) <> 'array' then
    raise exception 'A lista de matérias-primas está inválida.';
  end if;

  for v_item in select value from jsonb_array_elements(p_materials)
  loop
    v_count := v_count + 1;
    v_material_id := nullif(v_item->>'raw_material_id','')::uuid;
    v_quantity := nullif(v_item->>'quantity','')::numeric;
    v_unit := nullif(trim(v_item->>'unit'),'');
    if v_material_id is null or v_quantity is null or v_quantity <= 0 or v_unit is null then
      raise exception 'Cada matéria-prima precisa ter item, quantidade positiva e unidade.';
    end if;
    if v_material_id = any(v_seen) then
      raise exception 'A mesma matéria-prima foi adicionada mais de uma vez. Ajuste a quantidade em uma única linha.';
    end if;
    v_seen := array_append(v_seen,v_material_id);
    if coalesce((v_item->>'is_primary')::boolean,false) then
      v_primary_count := v_primary_count + 1;
    end if;
  end loop;
  if v_primary_count > 1 then
    raise exception 'Somente uma matéria-prima pode ser identificada como principal.';
  end if;

  insert into public.lab_experiments (
    code,title,objective,hypothesis,extraction_method,solvent,solvent_concentration,
    solvent_volume,solvent_volume_unit,plant_mass,plant_mass_unit,plant_solvent_ratio,
    maceration_start_at,planned_maceration_days,maceration_conditions,temperature_c,
    ph_initial,status,created_by
  ) values (
    p_experiment->>'code',trim(p_experiment->>'title'),
    nullif(p_experiment->>'objective',''),nullif(p_experiment->>'hypothesis',''),
    nullif(p_experiment->>'extraction_method',''),nullif(p_experiment->>'solvent',''),
    nullif(p_experiment->>'solvent_concentration','')::numeric,
    nullif(p_experiment->>'solvent_volume','')::numeric,
    nullif(p_experiment->>'solvent_volume_unit',''),
    nullif(p_experiment->>'plant_mass','')::numeric,
    nullif(p_experiment->>'plant_mass_unit',''),
    nullif(p_experiment->>'plant_solvent_ratio',''),
    nullif(p_experiment->>'maceration_start_at','')::timestamptz,
    nullif(p_experiment->>'planned_maceration_days','')::integer,
    nullif(p_experiment->>'maceration_conditions',''),
    nullif(p_experiment->>'temperature_c','')::numeric,
    nullif(p_experiment->>'ph_initial','')::numeric,
    coalesce(nullif(p_experiment->>'status',''),'draft'),v_user
  ) returning * into v_experiment;

  insert into public.lab_events(experiment_id,event_type,title,description,created_by)
  values (v_experiment.id,'created','Experimento criado','Código '||v_experiment.code,v_user);

  if v_experiment.maceration_start_at is not null then
    insert into public.lab_events(experiment_id,event_type,occurred_at,title,description,created_by)
    values (v_experiment.id,'maceration_started',v_experiment.maceration_start_at,
      'Início da maceração',coalesce(v_experiment.maceration_conditions,'Maceração iniciada.'),v_user);
  end if;

  for v_item in select value from jsonb_array_elements(p_materials)
  loop
    v_material_id := (v_item->>'raw_material_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_unit := trim(v_item->>'unit');

    select * into v_material from public.lab_raw_materials
      where id=v_material_id and active=true for update;
    if not found then raise exception 'Uma das matérias-primas não foi encontrada ou está inativa.'; end if;
    if lower(v_material.stock_unit) <> lower(v_unit) then
      raise exception 'A unidade informada para % não corresponde à unidade cadastrada (%).',v_material.name,v_material.stock_unit;
    end if;
    if v_material.stock_quantity < v_quantity then
      raise exception 'Saldo insuficiente de %. Disponível: % %.',v_material.name,v_material.stock_quantity,v_material.stock_unit;
    end if;
    if v_material.expires_at is not null and v_material.expires_at < current_date then
      raise exception 'A matéria-prima % está vencida e não pode ser utilizada.',v_material.name;
    end if;

    select exists(select 1 from public.lab_material_lots where raw_material_id=v_material_id)
      into v_has_lots;
    if v_has_lots then
      select coalesce(sum(quantity_available),0) into v_remaining
      from public.lab_material_lots
      where raw_material_id=v_material_id and status='available'
        and quantity_available > 0 and (expires_at is null or expires_at >= current_date);
      if v_remaining < v_quantity then
        raise exception 'Os lotes válidos de % não possuem saldo suficiente. Disponível em lotes: % %.',
          v_material.name,v_remaining,v_material.stock_unit;
      end if;
      v_remaining := v_quantity;
      for v_lot in
        select * from public.lab_material_lots
        where raw_material_id=v_material_id and status='available'
          and quantity_available > 0 and (expires_at is null or expires_at >= current_date)
        order by expires_at asc nulls last, received_at asc nulls last, created_at asc
        for update
      loop
        exit when v_remaining <= 0;
        v_take := least(v_lot.quantity_available,v_remaining);
        update public.lab_material_lots
          set quantity_available=quantity_available-v_take,
              status=case when quantity_available-v_take <= 0 then 'depleted' else status end
          where id=v_lot.id;
        insert into public.lab_experiment_lots(
          experiment_id,lot_id,quantity_used,unit,lot_code_snapshot,material_name_snapshot,created_by
        ) values (
          v_experiment.id,v_lot.id,v_take,v_material.stock_unit,v_lot.lot_code,v_material.name,v_user
        );
        v_remaining := v_remaining-v_take;
      end loop;
    end if;

    insert into public.lab_experiment_materials(
      experiment_id,raw_material_id,material_name_snapshot,quantity,unit,plant_part_snapshot,is_primary
    ) values (
      v_experiment.id,v_material.id,v_material.name,v_quantity,v_material.stock_unit,
      v_material.plant_part,coalesce((v_item->>'is_primary')::boolean,false)
    );

    insert into public.lab_stock_movements(
      item_type,raw_material_id,movement_type,quantity,unit,reason,created_by
    ) values (
      'raw_material',v_material.id,'exit',v_quantity,v_material.stock_unit,
      'Consumo no experimento '||v_experiment.code,v_user
    );

    v_material_summary := v_material_summary || jsonb_build_array(jsonb_build_object(
      'raw_material_id',v_material.id,'name',v_material.name,'quantity',v_quantity,
      'unit',v_material.stock_unit,'is_primary',coalesce((v_item->>'is_primary')::boolean,false)
    ));
  end loop;

  return jsonb_build_object('id',v_experiment.id,'code',v_experiment.code,'materials',v_material_summary);
end;
$function$;

revoke all on function public.lab_create_experiment_with_materials(jsonb,jsonb) from public, anon;
grant execute on function public.lab_create_experiment_with_materials(jsonb,jsonb) to authenticated;
