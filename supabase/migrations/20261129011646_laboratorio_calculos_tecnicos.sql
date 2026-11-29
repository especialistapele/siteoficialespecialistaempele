-- Histórico técnico das calculadoras do Laboratório Digital.
create table if not exists public.lab_calculation_records (
  id uuid primary key default gen_random_uuid(),
  calculation_type text not null check (calculation_type in ('plant_solvent_ratio','concentration_percent','dilution','batch_scaling','unit_conversion')),
  title text not null,
  inputs jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object'),
  result jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  notes text,
  linked_experiment_id uuid references public.lab_experiments(id) on delete set null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_lab_calculation_records_created_at on public.lab_calculation_records(created_at desc);
create index if not exists idx_lab_calculation_records_experiment on public.lab_calculation_records(linked_experiment_id);
alter table public.lab_calculation_records enable row level security;
drop policy if exists "Admins manage laboratory calculation records" on public.lab_calculation_records;
create policy "Admins manage laboratory calculation records"
on public.lab_calculation_records
for all to authenticated
using (public.is_admin())
with check (public.is_admin());
revoke all on public.lab_calculation_records from anon, public;
grant select, insert, update, delete on public.lab_calculation_records to authenticated;
comment on table public.lab_calculation_records is 'Histórico auditável de cálculos técnicos realizados no Laboratório Digital.';
