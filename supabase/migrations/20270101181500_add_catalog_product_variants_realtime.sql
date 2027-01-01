-- Keep the accounting view synchronized with current Showroom variant prices.
alter publication supabase_realtime add table public.catalog_product_variants;
