create table if not exists public.lab_collections (
 id uuid primary key default gen_random_uuid(),
 collection_code text not null unique check (char_length(trim(collection_code)) between 3 and 120),
 name text not null check (char_length(trim(name)) between 2 and 180),
 description text, payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object'),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists lab_collections_updated_at_idx on public.lab_collections(updated_at desc);
alter table public.lab_collections enable row level security;
drop policy if exists lab_collections_admin_only on public.lab_collections;
create policy lab_collections_admin_only on public.lab_collections for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert,update,delete on public.lab_collections to authenticated;
drop trigger if exists lab_collections_updated_at on public.lab_collections;
create trigger lab_collections_updated_at before update on public.lab_collections for each row execute function public.lab_set_updated_at();
drop trigger if exists lab_collections_audit on public.lab_collections;
create trigger lab_collections_audit after insert or update or delete on public.lab_collections for each row execute function public.lab_write_audit_log();
