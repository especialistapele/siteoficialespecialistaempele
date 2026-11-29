-- Hardening da funcao interna de auditoria e indices de chaves estrangeiras do laboratorio.
revoke execute on function public.lab_write_audit_log() from public, anon, authenticated;

create index if not exists lab_raw_materials_created_by_idx on public.lab_raw_materials(created_by);
create index if not exists lab_experiments_created_by_idx on public.lab_experiments(created_by);
create index if not exists lab_experiment_materials_experiment_idx on public.lab_experiment_materials(experiment_id);
create index if not exists lab_experiment_materials_material_idx on public.lab_experiment_materials(raw_material_id);
create index if not exists lab_events_created_by_idx on public.lab_events(created_by);
create index if not exists lab_evaluations_created_by_idx on public.lab_evaluations(created_by);
create index if not exists lab_evaluation_photos_evaluation_idx on public.lab_evaluation_photos(evaluation_id);
create index if not exists lab_evaluation_photos_created_by_idx on public.lab_evaluation_photos(created_by);
create index if not exists lab_diary_entries_created_by_idx on public.lab_diary_entries(created_by);
create index if not exists lab_references_created_by_idx on public.lab_references(created_by);
create index if not exists lab_experiment_references_reference_idx on public.lab_experiment_references(reference_id);
create index if not exists lab_experiment_references_created_by_idx on public.lab_experiment_references(created_by);
create index if not exists lab_material_lots_created_by_idx on public.lab_material_lots(created_by);
create index if not exists lab_experiment_lots_lot_idx on public.lab_experiment_lots(lot_id);
create index if not exists lab_experiment_lots_created_by_idx on public.lab_experiment_lots(created_by);
create index if not exists lab_formulations_previous_version_idx on public.lab_formulations(previous_version_id);
create index if not exists lab_formulations_created_by_idx on public.lab_formulations(created_by);
create index if not exists lab_formulation_ingredients_material_idx on public.lab_formulation_ingredients(raw_material_id);
create index if not exists lab_stability_studies_created_by_idx on public.lab_stability_studies(created_by);
create index if not exists lab_stability_points_created_by_idx on public.lab_stability_points(created_by);
create index if not exists lab_quality_checks_created_by_idx on public.lab_quality_checks(created_by);
