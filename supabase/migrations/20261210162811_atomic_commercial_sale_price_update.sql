create or replace function public.update_commercial_product_sale_price(p_product_id uuid,p_sale_price numeric,p_reason text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare v_previous numeric;
begin
 if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Acesso restrito a administradores.'; end if;
 if p_sale_price is null or p_sale_price<0 then raise exception 'Preço de venda inválido.'; end if;
 select sale_price into v_previous from public.commercial_stock_products where id=p_product_id for update;
 if not found then raise exception 'Produto comercial não encontrado.'; end if;
 insert into public.commercial_product_price_history(commercial_product_id,previous_price,new_price,changed_by,reason)
 values(p_product_id,v_previous,p_sale_price,auth.uid(),nullif(trim(p_reason),''));
 update public.commercial_stock_products set sale_price=p_sale_price,updated_at=now() where id=p_product_id;
end; $$;
revoke all on function public.update_commercial_product_sale_price(uuid,numeric,text) from public,anon;
grant execute on function public.update_commercial_product_sale_price(uuid,numeric,text) to authenticated;