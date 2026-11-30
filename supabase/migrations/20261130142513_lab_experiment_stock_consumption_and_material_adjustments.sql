-- Atomic experiment creation, FEFO lot consumption and auditable stock adjustments.

CREATE OR REPLACE FUNCTION public.lab_create_experiment_with_material(p_experiment jsonb, p_raw_material_id uuid DEFAULT NULL::uuid, p_quantity numeric DEFAULT NULL::numeric, p_unit text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_material public.lab_raw_materials%rowtype;
  v_experiment public.lab_experiments%rowtype;
  v_lot record;
  v_remaining numeric;
  v_take numeric;
  v_has_lots boolean := false;
begin
  if v_user is null or not public.is_admin() then
    raise exception 'Acesso administrativo obrigatório.';
  end if;
  if p_experiment is null or coalesce(trim(p_experiment->>'title'),'') = '' then
    raise exception 'Informe o nome do experimento.';
  end if;
  if (p_raw_material_id is null) <> (p_quantity is null) then
    raise exception 'Selecione a matéria-prima e informe a quantidade, ou deixe ambos vazios.';
  end if;
  if p_raw_material_id is not null and (p_quantity <= 0 or coalesce(trim(p_unit),'') = '') then
    raise exception 'Quantidade e unidade da matéria-prima são obrigatórias.';
  end if;

  insert into public.lab_experiments (
    code,title,objective,hypothesis,extraction_method,solvent,solvent_concentration,
    solvent_volume,solvent_volume_unit,plant_mass,plant_mass_unit,plant_solvent_ratio,
    maceration_start_at,planned_maceration_days,maceration_conditions,temperature_c,
    ph_initial,status,created_by
  ) values (
    p_experiment->>'code',
    trim(p_experiment->>'title'),
    nullif(p_experiment->>'objective',''),
    nullif(p_experiment->>'hypothesis',''),
    nullif(p_experiment->>'extraction_method',''),
    nullif(p_experiment->>'solvent',''),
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
    coalesce(nullif(p_experiment->>'status',''),'draft'),
    v_user
  ) returning * into v_experiment;

  insert into public.lab_events(experiment_id,event_type,title,description,created_by)
  values (v_experiment.id,'created','Experimento criado','Código '||v_experiment.code,v_user);

  if v_experiment.maceration_start_at is not null then
    insert into public.lab_events(experiment_id,event_type,occurred_at,title,description,created_by)
    values (v_experiment.id,'maceration_started',v_experiment.maceration_start_at,'Início da maceração',
      coalesce(v_experiment.maceration_conditions,'Maceração iniciada.'),v_user);
  end if;

  if p_raw_material_id is not null then
    select * into v_material from public.lab_raw_materials
      where id=p_raw_material_id and active=true for update;
    if not found then raise exception 'Matéria-prima não encontrada ou inativa.'; end if;
    if lower(v_material.stock_unit) <> lower(p_unit) then
      raise exception 'A unidade informada (%) não corresponde à unidade cadastrada (%).',p_unit,v_material.stock_unit;
    end if;
    if v_material.stock_quantity < p_quantity then
      raise exception 'Saldo insuficiente de %. Disponível: % %.',v_material.name,v_material.stock_quantity,v_material.stock_unit;
    end if;

    select exists(select 1 from public.lab_material_lots where raw_material_id=p_raw_material_id)
      into v_has_lots;
    if v_has_lots then
      select coalesce(sum(quantity_available),0) into v_remaining
      from public.lab_material_lots
      where raw_material_id=p_raw_material_id and status='available'
        and (expires_at is null or expires_at >= current_date);
      if v_remaining < p_quantity then
        raise exception 'Os lotes válidos de % não possuem saldo suficiente para rastrear este consumo. Disponível em lotes: % %.',
          v_material.name,v_remaining,v_material.stock_unit;
      end if;
      v_remaining := p_quantity;
      for v_lot in
        select * from public.lab_material_lots
        where raw_material_id=p_raw_material_id and status='available'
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
      experiment_id,raw_material_id,material_name_snapshot,quantity,unit,plant_part_snapshot
    ) values (
      v_experiment.id,v_material.id,v_material.name,p_quantity,v_material.stock_unit,v_material.plant_part
    );

    insert into public.lab_stock_movements(
      item_type,raw_material_id,movement_type,quantity,unit,reason,created_by
    ) values (
      'raw_material',v_material.id,'exit',p_quantity,v_material.stock_unit,
      'Consumo no experimento '||v_experiment.code,v_user
    );
  end if;

  return jsonb_build_object('id',v_experiment.id,'code',v_experiment.code);
end;
$function$


CREATE OR REPLACE FUNCTION public.lab_adjust_raw_material_stock(p_raw_material_id uuid, p_target_quantity numeric, p_target_unit text, p_reason text DEFAULT 'Ajuste manual do saldo'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_material public.lab_raw_materials%rowtype;
  v_lot record;
  v_delta numeric;
  v_remaining numeric;
  v_take numeric;
  v_unit_changed boolean;
  v_adjust_lot_code text;
begin
  if v_user is null or not public.is_admin() then
    raise exception 'Acesso administrativo obrigatório.';
  end if;
  if p_target_quantity is null or p_target_quantity < 0 then
    raise exception 'Informe uma quantidade válida (zero ou maior).';
  end if;
  if coalesce(trim(p_target_unit),'') = '' then
    raise exception 'Selecione a unidade do estoque.';
  end if;
  if char_length(trim(coalesce(p_reason,''))) < 2 then
    raise exception 'Informe o motivo do ajuste.';
  end if;

  select * into v_material from public.lab_raw_materials
    where id=p_raw_material_id and active=true for update;
  if not found then raise exception 'Matéria-prima não encontrada ou inativa.'; end if;

  v_unit_changed := lower(v_material.stock_unit) <> lower(p_target_unit);
  if v_unit_changed then
    if v_material.stock_quantity > 0 then
      insert into public.lab_stock_movements(item_type,raw_material_id,movement_type,quantity,unit,reason,created_by)
      values('raw_material',v_material.id,'exit',v_material.stock_quantity,v_material.stock_unit,
        'Zeragem para alteração de unidade: '||trim(p_reason),v_user);
    end if;
    update public.lab_material_lots
      set quantity_available=0,status='depleted'
      where raw_material_id=v_material.id and quantity_available > 0;
    update public.lab_raw_materials set stock_unit=p_target_unit where id=v_material.id;
    if p_target_quantity > 0 then
      insert into public.lab_stock_movements(item_type,raw_material_id,movement_type,quantity,unit,reason,created_by)
      values('raw_material',v_material.id,'entry',p_target_quantity,p_target_unit,
        'Novo saldo após alteração de unidade: '||trim(p_reason),v_user);
      v_adjust_lot_code := 'AJ-'||to_char(now(),'YYYYMMDDHH24MISS');
      insert into public.lab_material_lots(
        raw_material_id,lot_code,received_at,quantity_received,quantity_available,unit,
        status,notes,created_by,source_material_record
      ) values (
        v_material.id,v_adjust_lot_code,current_date,p_target_quantity,p_target_quantity,p_target_unit,
        'available','Saldo reclassificado após alteração de unidade. Não representa conversão entre unidades.',v_user,false
      );
    end if;
  else
    v_delta := p_target_quantity-v_material.stock_quantity;
    if v_delta > 0 then
      insert into public.lab_stock_movements(item_type,raw_material_id,movement_type,quantity,unit,reason,created_by)
      values('raw_material',v_material.id,'entry',v_delta,v_material.stock_unit,trim(p_reason),v_user);
      v_adjust_lot_code := 'AJ-'||to_char(now(),'YYYYMMDDHH24MISS');
      insert into public.lab_material_lots(
        raw_material_id,lot_code,received_at,quantity_received,quantity_available,unit,
        status,notes,created_by,source_material_record
      ) values (
        v_material.id,v_adjust_lot_code,current_date,v_delta,v_delta,v_material.stock_unit,
        'available','Entrada de ajuste de saldo.',v_user,false
      );
    elsif v_delta < 0 then
      select exists(select 1 from public.lab_material_lots where raw_material_id=v_material.id)
        into v_unit_changed;
      if v_unit_changed then
        select coalesce(sum(quantity_available),0) into v_remaining
        from public.lab_material_lots
        where raw_material_id=v_material.id and status='available'
          and (expires_at is null or expires_at >= current_date);
        if v_remaining < abs(v_delta) then
          raise exception 'Os lotes disponíveis não cobrem o ajuste solicitado. Saldo rastreável: % %.',v_remaining,v_material.stock_unit;
        end if;
        v_remaining := abs(v_delta);
        for v_lot in
          select * from public.lab_material_lots
          where raw_material_id=v_material.id and status='available' and quantity_available>0
            and (expires_at is null or expires_at >= current_date)
          order by expires_at asc nulls last,received_at asc nulls last,created_at asc
          for update
        loop
          exit when v_remaining<=0;
          v_take:=least(v_lot.quantity_available,v_remaining);
          update public.lab_material_lots
            set quantity_available=quantity_available-v_take,
                status=case when quantity_available-v_take<=0 then 'depleted' else status end
            where id=v_lot.id;
          v_remaining:=v_remaining-v_take;
        end loop;
      end if;
      insert into public.lab_stock_movements(item_type,raw_material_id,movement_type,quantity,unit,reason,created_by)
      values('raw_material',v_material.id,'exit',abs(v_delta),v_material.stock_unit,trim(p_reason),v_user);
    end if;
  end if;
  return jsonb_build_object('id',v_material.id,'quantity',p_target_quantity,'unit',p_target_unit);
end;
$function$


revoke all on function public.lab_create_experiment_with_material(jsonb,uuid,numeric,text) from public, anon;
revoke all on function public.lab_adjust_raw_material_stock(uuid,numeric,text,text) from public, anon;
grant execute on function public.lab_create_experiment_with_material(jsonb,uuid,numeric,text) to authenticated;
grant execute on function public.lab_adjust_raw_material_stock(uuid,numeric,text,text) to authenticated;
