-- Rollback-only smoke test against the deployed function. No real shipment is committed.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
do $$
declare
 belt text:='prod-1776133426358'; doll text:='prod_플라잉_모리L';
 sid text:='ship-__belt_link_rollback_check__';
 before_stock jsonb; before_channels jsonb; r jsonb; result jsonb; qty integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('cherop_inventory_sales_v1',0));
 perform 1 from public.app_state where id='cherop_main' for update;
 if exists(select 1 from public.sales_log where id=sid) then raise exception 'Test ID already exists; stop without changing it'; end if;
 select jsonb_agg(to_jsonb(i)-'updated_at' order by id) into before_stock from public.inventory i where product_id in (belt,doll);
 select jsonb_agg(to_jsonb(c)-'updated_at' order by id) into before_channels from public.channel_inventory c where product_id in (belt,doll);
 if (select count(*) from public.inventory where product_id in (belt,doll) and total_stock>=2)<>2 then raise exception 'Test requires two available units per product'; end if;
 r:=jsonb_build_array(jsonb_build_object('id',sid,'product_id',belt,'channel','자사몰','quantity',1,'amount',0,'sale_date','2026-12-02'));
 for qty in 1..2 loop
   r:=jsonb_set(r,'{0,quantity}',to_jsonb(qty));
   result:=public.apply_inventory_sales_v2(r,'[]',null,'{"name":"롤백 검증"}');
   if (result->>'needs_confirmation')::boolean then
     result:=public.apply_inventory_sales_v2(r,'[]',result->>'confirmation','{"name":"롤백 검증"}');
   end if;
   if result->>'needs_confirmation'<>'false' then raise exception 'Unexpected repeated consent'; end if;
   -- Re-read both inventories after saving, then resend the identical request.
   if exists(select 1 from public.inventory i join jsonb_array_elements(before_stock) b on b->>'product_id'=i.product_id
     where i.total_stock<>(b->>'total_stock')::integer-qty) then raise exception 'Both totals were not deducted 1:1'; end if;
   result:=public.apply_inventory_sales_v2(r);
   if jsonb_array_length(result->'linked_dolls')<>0 then raise exception 'Retry deducted doll again'; end if;
   if (select data->'inventory_sale_sources'->sid->'component'->>'quantity' from public.app_state where id='cherop_main')<>qty::text then raise exception 'Linked doll ledger was not saved'; end if;
 end loop;
 if (select count(*) from public.sales_log where id=sid and product_id=belt and quantity=2)<>1 then raise exception 'Shipment row not saved'; end if;
 perform public.apply_inventory_sales_v2('[]',jsonb_build_array(jsonb_build_object('id',sid)));
 if (select jsonb_agg(to_jsonb(i)-'updated_at' order by id) from public.inventory i where product_id in (belt,doll)) is distinct from before_stock then raise exception 'Cancellation did not restore both inventories'; end if;
 if (select jsonb_agg(to_jsonb(c)-'updated_at' order by id) from public.channel_inventory c where product_id in (belt,doll)) is distinct from before_channels then raise exception 'Cancellation did not restore original channels'; end if;
end $$;
rollback;
select 'PASS: deployed save/readback, same-ID retry, quantity increase, cancellation and original stock/channel restoration; entire test rolled back' as result,
 not exists(select 1 from public.sales_log where id='ship-__belt_link_rollback_check__') as no_test_sale,
 not exists(select 1 from public.app_state where id='cherop_main' and data->'inventory_sale_sources' ? 'ship-__belt_link_rollback_check__') as no_test_ledger;
