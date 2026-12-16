-- Laboratório Nutricional: bancada de simulações, composição alimentar e versionamento.
-- Mantém a biblioteca existente como fonte única das receitas e dos ingredientes já cadastrados.

create table if not exists public.nutritional_ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text,
  category text,
  brand text,
  manufacturer text,
  reference_basis_quantity numeric(12,4) not null default 100 check (reference_basis_quantity > 0),
  reference_basis_unit text not null default 'g' check (reference_basis_unit in ('g','ml')),
  density_g_ml numeric(12,6) check (density_g_ml is null or density_g_ml > 0),
  unit_weight_g numeric(12,4) check (unit_weight_g is null or unit_weight_g > 0),
  nutrients jsonb not null default '{}'::jsonb,
  source_type text not null default 'manual' check (source_type in ('official','manufacturer','manual','estimated')),
  source_name text,
  source_version text,
  source_reference text,
  source_url text,
  source_updated_at date,
  allergen_tags text[] not null default '{}',
  notes text,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_nutritional_ingredients_name on public.nutritional_ingredients using gin (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(brand,'')));
create index if not exists idx_nutritional_ingredients_source on public.nutritional_ingredients(source_type,source_name,active);

create table if not exists public.nutritional_simulations (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category_id uuid references public.nutritional_categories(id) on delete set null,
  source_recommendation_id uuid references public.nutritional_recommendations(id) on delete set null,
  parent_simulation_id uuid references public.nutritional_simulations(id) on delete set null,
  patient_id uuid references public.patients(id) on delete set null,
  version_no integer not null default 1 check (version_no > 0),
  status text not null default 'draft' check (status in ('draft','in_review','approved','published','discarded')),
  description text not null default '',
  preparation_method text not null default '',
  servings numeric(10,3) not null default 1 check (servings > 0),
  yield_quantity numeric(12,4) check (yield_quantity is null or yield_quantity > 0),
  yield_unit text check (yield_unit is null or yield_unit in ('g','ml')),
  clinical_context jsonb not null default '{}'::jsonb,
  calculation_result jsonb not null default '{}'::jsonb,
  source_recipe_snapshot jsonb not null default '{}'::jsonb,
  ingredient_sources_snapshot jsonb not null default '[]'::jsonb,
  notes text not null default '',
  validated_by_name text,
  validated_by_registration text,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  published_version_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_nutritional_simulations_status_date on public.nutritional_simulations(status,updated_at desc);
create index if not exists idx_nutritional_simulations_source on public.nutritional_simulations(source_recommendation_id,created_at desc);
create index if not exists idx_nutritional_simulations_patient on public.nutritional_simulations(patient_id,created_at desc);

create table if not exists public.nutritional_simulation_items (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.nutritional_simulations(id) on delete cascade,
  ingredient_id uuid references public.nutritional_ingredients(id) on delete set null,
  ingredient_name_snapshot text not null,
  quantity numeric(14,5),
  unit text,
  raw_quantity text not null default '',
  grams_equivalent numeric(14,5),
  conversion_method text,
  ingredient_snapshot jsonb not null default '{}'::jsonb,
  source_snapshot jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (quantity is null or quantity >= 0)
);
create index if not exists idx_nutritional_simulation_items_parent on public.nutritional_simulation_items(simulation_id,sort_order);

create table if not exists public.nutritional_reference_guidelines (
  id uuid primary key default gen_random_uuid(),
  reference_type text not null,
  title text not null,
  population text not null default '',
  equation_or_parameter text not null default '',
  criteria text not null default '',
  version text,
  source_name text,
  source_url text,
  publication_year integer,
  limitations text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(title,version)
);

create table if not exists public.nutritional_simulation_alerts (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.nutritional_simulations(id) on delete cascade,
  severity text not null check (severity in ('informative','attention','professional_review')),
  alert_code text not null,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_nutritional_simulation_alerts_parent on public.nutritional_simulation_alerts(simulation_id,severity);

create table if not exists public.nutritional_simulation_history (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.nutritional_simulations(id) on delete cascade,
  action text not null,
  changes jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_nutritional_simulation_history_parent on public.nutritional_simulation_history(simulation_id,created_at desc);

-- Versionamento imutável da biblioteca. A linha principal continua sendo o identificador estável da receita.
create table if not exists public.nutritional_recommendation_versions (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references public.nutritional_recommendations(id) on delete restrict,
  version_no integer not null check (version_no > 0),
  snapshot jsonb not null,
  status text not null default 'published' check (status in ('review','approved','published','superseded')),
  source_simulation_id uuid references public.nutritional_simulations(id) on delete set null,
  validated_by_name text,
  validated_by_registration text,
  approved_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(recommendation_id,version_no)
);
create index if not exists idx_nutritional_recommendation_versions_parent on public.nutritional_recommendation_versions(recommendation_id,version_no desc);
alter table public.nutritional_recommendations add column if not exists current_version_no integer not null default 1;

-- Preserva o estado atual de cada recomendação como versão inicial, sem duplicar a receita.
insert into public.nutritional_recommendation_versions
  (recommendation_id,version_no,snapshot,status,created_by,created_at)
select
  r.id, 1,
  jsonb_build_object(
    'id',r.id,'content_type',r.content_type,'category_id',r.category_id,'title',r.title,
    'description',r.description,'educational_purpose',r.educational_purpose,
    'preparation_method',r.preparation_method,'suggested_consumption',r.suggested_consumption,
    'precautions',r.precautions,'notes',r.notes,'image_path',r.image_path,
    'ingredients',coalesce((
      select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'quantity',i.quantity,'sort_order',i.sort_order) order by i.sort_order)
      from public.nutritional_recommendation_ingredients i where i.recommendation_id=r.id
    ),'[]'::jsonb)
  ),
  'published',r.created_by,r.created_at
from public.nutritional_recommendations r
where not exists (
  select 1 from public.nutritional_recommendation_versions v
  where v.recommendation_id=r.id and v.version_no=1
);

insert into public.nutritional_reference_guidelines
  (reference_type,title,population,equation_or_parameter,criteria,version,source_name,source_url,publication_year,limitations)
values
  ('food_composition','Tabela Brasileira de Composição de Alimentos — TACO','Alimentos e preparações da base brasileira','Composição por 100 g de parte comestível','Usar apenas o alimento e estado de preparo correspondentes à entrada consultada.','4ª edição revisada e ampliada','NEPA/UNICAMP','https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/taco_4_edicao_ampliada_e_revisada.pdf',2011,'A tabela não cobre necessariamente produtos industrializados específicos; nutrientes marcados como NA ou traço não devem ser convertidos em zero sem regra explícita.'),
  ('food_composition','Tabela Brasileira de Composição de Alimentos — TBCA','Alimentos e preparações da base brasileira','Composição por 100 g de parte comestível quando aplicável','Registrar a versão e o alimento específico consultado.','Versão 7.3','USP / FoRC','https://www.tbca.net.br/',2025,'Consultar as condições de uso e atribuição da TBCA. A existência de um alimento semelhante não autoriza correspondência automática com uma marca ou formulação específica.')
on conflict(title,version) do nothing;

alter table public.nutritional_ingredients enable row level security;
alter table public.nutritional_simulations enable row level security;
alter table public.nutritional_simulation_items enable row level security;
alter table public.nutritional_reference_guidelines enable row level security;
alter table public.nutritional_simulation_alerts enable row level security;
alter table public.nutritional_simulation_history enable row level security;
alter table public.nutritional_recommendation_versions enable row level security;

drop policy if exists nutritional_ingredients_admin_all on public.nutritional_ingredients;
create policy nutritional_ingredients_admin_all on public.nutritional_ingredients for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_simulations_admin_all on public.nutritional_simulations;
create policy nutritional_simulations_admin_all on public.nutritional_simulations for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_simulation_items_admin_all on public.nutritional_simulation_items;
create policy nutritional_simulation_items_admin_all on public.nutritional_simulation_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_reference_guidelines_admin_all on public.nutritional_reference_guidelines;
create policy nutritional_reference_guidelines_admin_all on public.nutritional_reference_guidelines for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_simulation_alerts_admin_all on public.nutritional_simulation_alerts;
create policy nutritional_simulation_alerts_admin_all on public.nutritional_simulation_alerts for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_simulation_history_admin_all on public.nutritional_simulation_history;
create policy nutritional_simulation_history_admin_all on public.nutritional_simulation_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists nutritional_recommendation_versions_admin_all on public.nutritional_recommendation_versions;
create policy nutritional_recommendation_versions_admin_all on public.nutritional_recommendation_versions for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select,insert,update,delete on public.nutritional_ingredients,public.nutritional_simulations,public.nutritional_simulation_items,public.nutritional_reference_guidelines,public.nutritional_simulation_alerts,public.nutritional_simulation_history,public.nutritional_recommendation_versions to authenticated;
