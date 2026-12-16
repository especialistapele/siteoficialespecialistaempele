
create table if not exists public.nutritional_categories (
 id uuid primary key default gen_random_uuid(), content_type text not null check(content_type in ('recipe','formula','educational')),
 name text not null, sort_order integer not null default 0, active boolean not null default true, created_at timestamptz not null default now(), unique(content_type,name)
);
create table if not exists public.nutritional_recommendations (
 id uuid primary key default gen_random_uuid(), content_type text not null check(content_type in ('recipe','formula','educational')),
 category_id uuid references public.nutritional_categories(id) on delete set null, title text not null, description text not null default '',
 educational_purpose text not null default '', preparation_method text not null default '', suggested_consumption text not null default '',
 precautions text not null default '', notes text not null default '', image_path text,
 status text not null default 'draft' check(status in ('draft','published','archived')),
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_nutritional_recommendations_type_status on public.nutritional_recommendations(content_type,status,updated_at desc);
create index if not exists idx_nutritional_recommendations_category on public.nutritional_recommendations(category_id);
create table if not exists public.nutritional_recommendation_ingredients (
 id uuid primary key default gen_random_uuid(), recommendation_id uuid not null references public.nutritional_recommendations(id) on delete cascade,
 name text not null, quantity text not null default '', sort_order integer not null default 0, created_at timestamptz not null default now()
);
create index if not exists idx_nutritional_ingredients_parent on public.nutritional_recommendation_ingredients(recommendation_id,sort_order);
create table if not exists public.nutritional_pdf_templates (
 id uuid primary key default gen_random_uuid(), name text not null, description text not null default '',
 accent_color text not null default '#b58b52' check(accent_color ~ '^#[0-9A-Fa-f]{6}$'),
 footer_text text not null default 'Especialista em Pele · www.especialistaempele.com.br',
 active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.nutritional_recommendation_deliveries (
 id uuid primary key default gen_random_uuid(), recommendation_id uuid not null references public.nutritional_recommendations(id) on delete restrict,
 patient_id uuid not null references public.patients(id) on delete restrict,
 support_document_id uuid references public.support_documents(id) on delete set null, pdf_path text not null, file_name text not null,
 channel text not null default 'panel' check(channel in ('panel','whatsapp_share')),
 status text not null default 'available' check(status in ('available','share_sheet_completed','whatsapp_opened')),
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists idx_nutritional_deliveries_patient_date on public.nutritional_recommendation_deliveries(patient_id,created_at desc);
create index if not exists idx_nutritional_deliveries_recommendation on public.nutritional_recommendation_deliveries(recommendation_id,created_at desc);
alter table public.nutritional_categories enable row level security;
alter table public.nutritional_recommendations enable row level security;
alter table public.nutritional_recommendation_ingredients enable row level security;
alter table public.nutritional_pdf_templates enable row level security;
alter table public.nutritional_recommendation_deliveries enable row level security;
create policy nutritional_categories_admin_all on public.nutritional_categories for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy nutritional_recommendations_admin_all on public.nutritional_recommendations for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy nutritional_ingredients_admin_all on public.nutritional_recommendation_ingredients for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy nutritional_pdf_templates_admin_all on public.nutritional_pdf_templates for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy nutritional_deliveries_admin_all on public.nutritional_recommendation_deliveries for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select,insert,update,delete on public.nutritional_categories,public.nutritional_recommendations,public.nutritional_recommendation_ingredients,public.nutritional_pdf_templates,public.nutritional_recommendation_deliveries to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nutritional-recommendations','nutritional-recommendations',false,10485760,array['image/jpeg','image/png','image/webp','image/avif']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy nutritional_images_admin_select on storage.objects for select to authenticated using(bucket_id='nutritional-recommendations' and public.is_admin());
create policy nutritional_images_admin_insert on storage.objects for insert to authenticated with check(bucket_id='nutritional-recommendations' and public.is_admin());
create policy nutritional_images_admin_update on storage.objects for update to authenticated using(bucket_id='nutritional-recommendations' and public.is_admin()) with check(bucket_id='nutritional-recommendations' and public.is_admin());
create policy nutritional_images_admin_delete on storage.objects for delete to authenticated using(bucket_id='nutritional-recommendations' and public.is_admin());
insert into public.nutritional_categories(content_type,name,sort_order)
values('recipe','Bebidas e Smoothies',10),('formula','Fórmulas Nutricionais',10),('educational','Materiais Educativos',10)
on conflict(content_type,name) do nothing;
insert into public.nutritional_pdf_templates(name,description,accent_color,footer_text,active)
select 'Padrão Especialista em Pele','Layout A4 minimalista para recomendações educativas.','#b58b52','Especialista em Pele · Danielle Brito · www.especialistaempele.com.br',true
where not exists(select 1 from public.nutritional_pdf_templates where name='Padrão Especialista em Pele');
with category as(select id from public.nutritional_categories where content_type='recipe' and name='Bebidas e Smoothies' limit 1),
recipe as(
 insert into public.nutritional_recommendations(content_type,category_id,title,description,educational_purpose,preparation_method,suggested_consumption,precautions,notes,status)
 select 'recipe',category.id,'Smoothie de Soja com Psyllium e Proteína Vegetal',
 'Preparação cremosa à base de bebida de soja sem açúcar, proteína isolada de soja e psyllium. Combina proteína vegetal e fibras solúveis.',
 'Combinação alimentar que fornece proteína vegetal e fibra solúvel. O psyllium pode contribuir para a saciedade e auxiliar na resposta glicêmica após as refeições.',
 'Colocar a bebida de soja no liquidificador, adicionar a proteína isolada e bater até obter uma mistura homogênea. Acrescentar o psyllium, misturar e consumir logo após o preparo.',
 '',
 'Introduzir o psyllium gradualmente.\nManter hidratação adequada.\nNão consumir o psyllium seco.\nPessoas com dificuldade de deglutição devem evitar seu uso.\nAvaliar possíveis interações com medicamentos e necessidade de intervalo entre as tomadas.\nNão apresentar a preparação como tratamento para diabetes, resistência à insulina ou emagrecimento.',
 'Formulação experimental de referência, não uma receita médica ou nutricional validada. As quantidades permanecem editáveis para revisão antes da publicação. Identificar como sugestão alimentar educativa, não como prescrição nutricional individualizada.',
 'draft'
 from category where not exists(select 1 from public.nutritional_recommendations where content_type='recipe' and title='Smoothie de Soja com Psyllium e Proteína Vegetal')
 returning id
)
insert into public.nutritional_recommendation_ingredients(recommendation_id,name,quantity,sort_order)
select recipe.id,ingredient.name,ingredient.quantity,ingredient.sort_order from recipe
cross join(values('Bebida de soja sem açúcar','200 ml',1),('Proteína isolada de soja natural, sem açúcar','15 a 20 g',2),('Psyllium puro','2 a 3 g',3)) as ingredient(name,quantity,sort_order);
