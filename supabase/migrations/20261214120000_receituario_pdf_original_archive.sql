-- Arquivamento do PDF original de cada receituário emitido.
-- Registros antigos permanecem válidos; pdf_path nulo indica emissão legada
-- cujo PDF poderá ser reconstruído a partir dos dados históricos.
alter table if exists public.receituario_issued
  add column if not exists pdf_path text;

create index if not exists receituario_issued_pdf_path_idx
  on public.receituario_issued (pdf_path)
  where pdf_path is not null;
