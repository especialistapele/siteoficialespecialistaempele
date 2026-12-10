create table if not exists public.commercial_product_price_history (
 id uuid primary key default gen_random_uuid(),
 commercial_product_id uuid not null references public.commercial_stock_products(id) on delete restrict,
 previous_price numeric not null check (previous_price>=0), new_price numeric not null check (new_price>=0),
 changed_at timestamptz not null default now(), changed_by uuid references auth.users(id) on delete set null, reason text
);
create index if not exists commercial_product_price_history_product_idx on public.commercial_product_price_history(commercial_product_id,changed_at desc);
alter table public.commercial_product_price_history enable row level security;
drop policy if exists commercial_product_price_history_admin on public.commercial_product_price_history;
create policy commercial_product_price_history_admin on public.commercial_product_price_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.commercial_product_price_history to authenticated;