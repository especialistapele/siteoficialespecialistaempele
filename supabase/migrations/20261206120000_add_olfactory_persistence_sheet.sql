alter table public.lab_evaluations
  add column if not exists olfactory_test_sheet jsonb not null default '{}'::jsonb;

comment on column public.lab_evaluations.olfactory_test_sheet is
  'Ficha olfativa detalhada por período: identificação, preparo, matérias-primas, fita, impressão inicial, persistência temporal, comparação, decisão e observações.';
