create or replace function public.lab_transfer_production_batch(
 p_batch_id uuid,p_quantity numeric,p_destination text default null,p_notes text default null
) returns uuid language plpgsql security invoker set search_path='public'
as $$
declare
 b public.lab_production_batches%rowtype; p public.lab_manufactured_products%rowtype;
 v_product_id uuid; v_transfer_id uuid; v_code text; v_sku text; v_component record;
 v_stock_unit text; v_component_need numeric; v_component_stock numeric; v_component_name text;
 v_planned_units numeric; v_scale numeric; v_batch_cost numeric; v_existing_stock numeric; v_existing_cost numeric;
begin
 if not public.is_admin() then raise exception 'Acesso administrativo obrigatório'; end if;
 select * into b from public.lab_production_batches where id=p_batch_id for update;
 if not found then raise exception 'Lote de produção não encontrado'; end if;
 if b.status<>'approved' then raise exception 'Somente lotes aprovados podem ser transferidos'; end if;
 if b.technical_sheet_generated_at is null then raise exception 'Gere a ficha técnica PDF antes de liberar para venda'; end if;
 if p_quantity is null or p_quantity<=0 or p_quantity<>b.released_quantity then raise exception 'Transfira exatamente a quantidade de frações liberadas'; end if;
 if exists(select 1 from public.lab_production_transfers where batch_id=p_batch_id) then raise exception 'Este lote já foi transferido'; end if;
 select * into p from public.lab_manufactured_products where id=b.product_id;
 if not found then raise exception 'Produto fabricado não encontrado'; end if;
 v_planned_units:=nullif(b.commercial_planning_snapshot->'line'->>'units','')::numeric;
 if v_planned_units is null or v_planned_units<=0 then v_planned_units:=p_quantity; end if;
 v_scale:=p_quantity/v_planned_units;
 v_batch_cost:=nullif(b.commercial_cost_snapshot->>'direct_cost_per_unit','')::numeric;
 for v_component in
  select (r.value->>'commercial_product_id')::uuid commercial_product_id,sum((r.value->>'quantity')::numeric) planned_quantity,
   min(lower(trim(r.value->>'unit'))) unit_min,max(lower(trim(r.value->>'unit'))) unit_max
  from jsonb_array_elements(coalesce(b.commercial_planning_snapshot->'requirements','[]'::jsonb)) r(value)
  where nullif(r.value->>'commercial_product_id','') is not null
  group by (r.value->>'commercial_product_id')::uuid order by 1
 loop
  select stock_quantity,unit,name into v_component_stock,v_stock_unit,v_component_name from public.commercial_stock_products where id=v_component.commercial_product_id and active=true for update;
  if not found then raise exception 'Componente comercial inativo ou não encontrado: %',v_component.commercial_product_id; end if;
  if v_component.unit_min<>v_component.unit_max then raise exception 'Unidades divergentes no retrato do componente %.',v_component_name; end if;
  if (case when v_component.unit_min in ('un','unidade','unidades','frasco','bisnaga') then 'un' else v_component.unit_min end)<>(case when lower(trim(v_stock_unit)) in ('un','unidade','unidades','frasco','bisnaga') then 'un' else lower(trim(v_stock_unit)) end) then
   raise exception 'Unidade do componente % incompatível com o estoque comercial.',v_component_name;
  end if;
  v_component_need:=v_component.planned_quantity*v_scale;
  if v_component_stock<v_component_need then raise exception 'Estoque insuficiente do componente %: necessário %, disponível %.',v_component_name,v_component_need,v_component_stock; end if;
 end loop;
 select commercial_product_id into v_product_id from public.commercial_product_formula_links where manufactured_product_id=b.product_id for update;
 if found then
  select stock_quantity,cost_price into v_existing_stock,v_existing_cost from public.commercial_stock_products where id=v_product_id and active=true for update;
  if not found then raise exception 'Produto comercial vinculado está inativo ou não existe'; end if;
  update public.commercial_stock_products set stock_quantity=stock_quantity+p_quantity,
   cost_price=case when v_batch_cost is null then cost_price when coalesce(v_existing_stock,0)+p_quantity>0 then ((coalesce(v_existing_stock,0)*coalesce(v_existing_cost,0))+(p_quantity*v_batch_cost))/(coalesce(v_existing_stock,0)+p_quantity) else v_batch_cost end,
   expires_at=coalesce(b.expires_at,expires_at),updated_at=now() where id=v_product_id;
 else
  v_sku:=coalesce(p.code,'LAB')||'-'||b.batch_code;
  insert into public.commercial_stock_products(sku,name,category,brand,unit,cost_price,sale_price,stock_quantity,minimum_stock,expires_at,active,notes,created_by)
  values(v_sku,p.name,p.category,'Produção própria','un',coalesce(v_batch_cost,0),0,p_quantity,0,b.expires_at,true,
   'Origem Laboratório Digital | lote '||b.batch_code||' | '||coalesce(b.fraction_volume::text,'')||' '||coalesce(b.fraction_unit,'')||' por unidade'||coalesce(' | '||p_notes,''),auth.uid())
  returning id into v_product_id;
  insert into public.commercial_product_formula_links(manufactured_product_id,commercial_product_id,created_by) values(b.product_id,v_product_id,auth.uid());
 end if;
 for v_component in
  select (r.value->>'commercial_product_id')::uuid commercial_product_id,sum((r.value->>'quantity')::numeric) planned_quantity,
   case when sum((r.value->>'quantity')::numeric)>0 then sum((r.value->>'quantity')::numeric*coalesce(nullif(r.value->>'unit_cost','')::numeric,0))/sum((r.value->>'quantity')::numeric) else 0 end unit_cost
  from jsonb_array_elements(coalesce(b.commercial_planning_snapshot->'requirements','[]'::jsonb)) r(value)
  where nullif(r.value->>'commercial_product_id','') is not null
  group by (r.value->>'commercial_product_id')::uuid order by 1
 loop
  select name into v_component_name from public.commercial_stock_products where id=v_component.commercial_product_id;
  v_component_need:=v_component.planned_quantity*v_scale;
  update public.commercial_stock_products set stock_quantity=stock_quantity-v_component_need,updated_at=now() where id=v_component.commercial_product_id;
  insert into public.commercial_stock_movements(product_id,movement_type,quantity,unit_cost,reason,created_by)
  values(v_component.commercial_product_id,'consumo_producao',v_component_need,v_component.unit_cost,'Consumo de embalagem/componente no lote '||b.batch_code,auth.uid());
 end loop;
 v_code:='TR-'||to_char(now(),'YYYYMMDD-HH24MISS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.lab_production_transfers(batch_id,commercial_product_id,transfer_code,quantity,unit,transferred_by,destination,notes,product_snapshot,batch_snapshot)
 values(b.id,v_product_id,v_code,p_quantity,'un',auth.uid(),p_destination,p_notes,
  jsonb_build_object('product_id',p.id,'code',p.code,'name',p.name,'category',p.category,'formula_id',p.formula_id,'formula_version',p.formula_version),
  jsonb_build_object('batch_id',b.id,'batch_code',b.batch_code,'manufacture_date',b.manufacture_date,'expires_at',b.expires_at,'bulk_quantity',b.bulk_quantity,'bulk_unit',b.bulk_unit,'fraction_count',b.fraction_count,'fraction_volume',b.fraction_volume,'fraction_unit',b.fraction_unit,'quantity',p_quantity,'unit','un','technical_sheet_generated_at',b.technical_sheet_generated_at,'commercial_cost_snapshot',b.commercial_cost_snapshot,'commercial_planning_snapshot',b.commercial_planning_snapshot))
 returning id into v_transfer_id;
 insert into public.commercial_stock_movements(product_id,movement_type,quantity,unit_cost,reason,created_by)
 values(v_product_id,'entrada',p_quantity,coalesce(v_batch_cost,0),'Transferência rastreada do Laboratório Digital: '||v_code,auth.uid());
 update public.lab_production_batches set status='transferred',sale_released_at=now(),sale_released_by=auth.uid(),updated_at=now() where id=b.id;
 return v_transfer_id;
end; $$;
revoke all on function public.lab_transfer_production_batch(uuid,numeric,text,text) from public,anon;
grant execute on function public.lab_transfer_production_batch(uuid,numeric,text,text) to authenticated;