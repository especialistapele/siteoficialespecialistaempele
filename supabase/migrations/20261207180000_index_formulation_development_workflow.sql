create index if not exists lab_experiments_formulation_batch_idx on public.lab_experiments(formulation_batch_id);
create index if not exists lab_formulation_batches_created_by_idx on public.lab_formulation_batches(created_by);
create index if not exists lab_formulation_assessments_batch_idx on public.lab_formulation_assessments(batch_id);
create index if not exists lab_formulation_assessments_created_by_idx on public.lab_formulation_assessments(created_by);
create index if not exists lab_formulation_assessments_updated_by_idx on public.lab_formulation_assessments(updated_by);
create index if not exists lab_formulation_fillings_created_by_idx on public.lab_formulation_fillings(created_by);
create index if not exists lab_formulation_fillings_experiment_idx on public.lab_formulation_fillings(experiment_id);
create index if not exists lab_formulation_fillings_formulation_idx on public.lab_formulation_fillings(formulation_id);