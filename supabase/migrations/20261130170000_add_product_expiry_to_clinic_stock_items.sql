alter table public.clinic_stock_items
  add column if not exists expires_at date;

comment on column public.clinic_stock_items.expires_at is
  'Validade informada no cadastro do produto; para controle por lote, a validade específica de cada recebimento permanece em clinic_stock_lots.expires_at.';
