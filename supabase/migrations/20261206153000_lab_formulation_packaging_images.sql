-- Store one private packaging image per formulation and reuse it in derived experiments.
alter table public.lab_formulations
  add column if not exists packaging_image_path text;

alter table public.lab_experiments
  add column if not exists packaging_image_path text;

-- The existing laboratorio-digital bucket is private. Only administrators can
-- read, upload, replace, or remove formulation/experiment packaging images.
drop policy if exists lab_packaging_images_select_admin on storage.objects;
create policy lab_packaging_images_select_admin
  on storage.objects for select to authenticated
  using (bucket_id = 'laboratorio-digital' and public.is_admin());

drop policy if exists lab_packaging_images_insert_admin on storage.objects;
create policy lab_packaging_images_insert_admin
  on storage.objects for insert to authenticated
  with check (bucket_id = 'laboratorio-digital' and public.is_admin());

drop policy if exists lab_packaging_images_update_admin on storage.objects;
create policy lab_packaging_images_update_admin
  on storage.objects for update to authenticated
  using (bucket_id = 'laboratorio-digital' and public.is_admin())
  with check (bucket_id = 'laboratorio-digital' and public.is_admin());

drop policy if exists lab_packaging_images_delete_admin on storage.objects;
create policy lab_packaging_images_delete_admin
  on storage.objects for delete to authenticated
  using (bucket_id = 'laboratorio-digital' and public.is_admin());
