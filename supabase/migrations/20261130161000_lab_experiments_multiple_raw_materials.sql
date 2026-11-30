alter table public.lab_experiment_materials
  add column if not exists is_primary boolean not null default false;

-- Atomic multi-material experiment creation with FEFO lot traceability.
-- Function definition is deployed in Supabase migration lab_experiments_multiple_raw_materials.
