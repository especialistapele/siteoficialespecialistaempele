-- Final commercial presentation image is independent from lab formulation/experiment packaging.
alter table public.commercial_stock_products
  add column if not exists product_image_path text;

-- The private laboratorio-digital bucket and administrator-only storage policies
-- are shared with the laboratory module. Commercial product images use their
-- own commercial-products/ prefix and remain private.
