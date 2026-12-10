-- Query indexes for the commercial planning, forecasting and traceability screens.
create index if not exists idx_commercial_formula_components_formulation
  on public.commercial_formula_components(formulation_id);
create index if not exists idx_commercial_formula_components_product
  on public.commercial_formula_components(commercial_product_id);
create index if not exists idx_commercial_supplier_offers_material_active
  on public.commercial_supplier_offers(raw_material_id,active);
create index if not exists idx_commercial_material_lot_costs_material_lot
  on public.commercial_material_lot_costs(raw_material_id,material_lot_id);
create index if not exists idx_commercial_material_reservations_active_material
  on public.commercial_material_reservations(raw_material_id,status);
create index if not exists idx_commercial_material_reservations_simulation
  on public.commercial_material_reservations(simulation_id,status);
create index if not exists idx_commercial_product_formula_links_manufactured
  on public.commercial_product_formula_links(manufactured_product_id);
create index if not exists idx_commercial_production_simulations_created
  on public.commercial_production_simulations(created_at desc);
create index if not exists idx_lab_production_batches_simulation_status
  on public.lab_production_batches(commercial_simulation_id,status);
create index if not exists idx_lab_production_transfers_batch
  on public.lab_production_transfers(batch_id);
create index if not exists idx_commercial_sales_status_date
  on public.commercial_sales(status,sale_date desc);
create index if not exists idx_commercial_sale_items_product_sale
  on public.commercial_sale_items(product_id,sale_id);
create index if not exists idx_commercial_stock_movements_product_date
  on public.commercial_stock_movements(product_id,movement_at desc);
create index if not exists idx_lab_experiments_formulation_status
  on public.lab_experiments(formulation_id,status);
create index if not exists idx_lab_evaluations_experiment_due
  on public.lab_evaluations(experiment_id,due_date,evaluated_at);
