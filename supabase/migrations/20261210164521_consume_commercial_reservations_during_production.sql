create or replace function public.lab_consume_material_lot_for_production(p_lot_id uuid,p_quantity numeric,p_batch_id uuid)
returns void language plpgsql security invoker set search_path='public'
as $$
declare l public.lab_material_lots%rowtype; v_simulation_id uuid;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='admin') then raise exception 'Acesso administrativo obrigatório'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Quantidade inválida'; end if;
 select * into l from public.lab_material_lots where id=p_lot_id for update;
 if not found then raise exception 'Lote de matéria-prima não encontrado'; end if;
 if l.status<>'available' or coalesce(l.quantity_available,0)<p_quantity then raise exception 'Saldo insuficiente ou lote indisponível'; end if;
 select commercial_simulation_id into v_simulation_id from public.lab_production_batches where id=p_batch_id for update;
 update public.lab_material_lots set quantity_available=quantity_available-p_quantity,
  status=case when quantity_available-p_quantity<=0 then 'depleted' else status end,updated_at=now() where id=p_lot_id;
 insert into public.lab_stock_movements(item_type,raw_material_id,movement_type,quantity,unit,reason,created_by)
 values('raw_material',l.raw_material_id,'exit',p_quantity,l.unit,'Consumo no lote de produção '||p_batch_id::text,auth.uid());
 if v_simulation_id is not null then
  update public.commercial_material_reservations
   set quantity=case when quantity<=p_quantity then quantity else quantity-p_quantity end,
       status=case when quantity<=p_quantity then 'consumed' else 'active' end,
       released_at=case when quantity<=p_quantity then now() else null end
   where simulation_id=v_simulation_id and raw_material_id=l.raw_material_id and status='active'
     and lower(trim(unit))=lower(trim(l.unit));
 end if;
end; $$;
revoke all on function public.lab_consume_material_lot_for_production(uuid,numeric,uuid) from public,anon;
grant execute on function public.lab_consume_material_lot_for_production(uuid,numeric,uuid) to authenticated;