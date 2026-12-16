create table if not exists public.catalog_product_technical_labels (
  id uuid primary key default gen_random_uuid(),
  technical_info_id uuid not null references public.catalog_product_technical_info(id) on delete cascade,
  slot text not null check (slot in ('primary_front','primary_back','secondary_front','secondary_back')),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/avif')),
  file_size bigint not null check (file_size > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (technical_info_id, slot)
);

create index if not exists idx_catalog_technical_labels_info
  on public.catalog_product_technical_labels(technical_info_id);

alter table public.catalog_product_technical_labels enable row level security;

create policy catalog_technical_labels_admin_manage
  on public.catalog_product_technical_labels
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete
  on public.catalog_product_technical_labels to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-technical-labels', 'catalog-technical-labels', false, 12582912,
        array['image/jpeg','image/png','image/webp','image/avif']::text[])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy catalog_technical_labels_storage_select_admin
  on storage.objects for select to authenticated
  using (bucket_id = 'catalog-technical-labels' and public.is_admin());

create policy catalog_technical_labels_storage_insert_admin
  on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog-technical-labels' and public.is_admin());

create policy catalog_technical_labels_storage_update_admin
  on storage.objects for update to authenticated
  using (bucket_id = 'catalog-technical-labels' and public.is_admin())
  with check (bucket_id = 'catalog-technical-labels' and public.is_admin());

create policy catalog_technical_labels_storage_delete_admin
  on storage.objects for delete to authenticated
  using (bucket_id = 'catalog-technical-labels' and public.is_admin());
