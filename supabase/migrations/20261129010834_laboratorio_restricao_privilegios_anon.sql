-- Remove grants padrao excessivos das tabelas privadas do Laboratorio Digital.
-- O acesso via Data API fica limitado a authenticated, e o RLS continua exigindo public.is_admin().
revoke all privileges on table
 public.lab_raw_materials, public.lab_experiments, public.lab_experiment_materials,
 public.lab_events, public.lab_evaluations, public.lab_evaluation_photos,
 public.lab_diary_entries, public.lab_references, public.lab_experiment_references,
 public.lab_material_lots, public.lab_experiment_lots, public.lab_formulations,
 public.lab_formulation_ingredients, public.lab_stability_studies,
 public.lab_stability_points, public.lab_quality_checks
from anon, public, authenticated;
grant select, insert, update, delete on table
 public.lab_raw_materials, public.lab_experiments, public.lab_experiment_materials,
 public.lab_events, public.lab_evaluations, public.lab_evaluation_photos,
 public.lab_diary_entries, public.lab_references, public.lab_experiment_references,
 public.lab_material_lots, public.lab_experiment_lots, public.lab_formulations,
 public.lab_formulation_ingredients, public.lab_stability_studies,
 public.lab_stability_points, public.lab_quality_checks
to authenticated;

revoke all privileges on table public.lab_audit_log from anon, public, authenticated;
grant select on table public.lab_audit_log to authenticated;
