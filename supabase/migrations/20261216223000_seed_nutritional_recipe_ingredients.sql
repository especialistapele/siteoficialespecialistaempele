-- Cadastro inicial no banco nutricional a partir da receita já existente.
-- Não inventa composição nutricional: os nutrientes permanecem vazios até consulta a fonte confiável.
with recipe as (
  select r.id from public.nutritional_recommendations r
  where r.content_type='recipe' and r.title='Smoothie de Soja com Psyllium e Proteína Vegetal'
  order by r.created_at limit 1
),
recipe_items as (
  select i.name,i.quantity,lower(trim(i.name)) as normalized_name
  from public.nutritional_recommendation_ingredients i join recipe r on r.id=i.recommendation_id
),
ingredient_seed as (
  select ri.name,ri.normalized_name,
    case when lower(ri.name) like '%bebida de soja%' then 'Bebidas vegetais'
         when lower(ri.name) like '%proteína isolada%' then 'Proteínas vegetais'
         when lower(ri.name) like '%psyllium%' then 'Fibras' else 'Outros alimentos' end as category,
    case when lower(ri.name) like '%bebida de soja%' then 'ml' else 'g' end as basis_unit,
    ri.quantity
  from recipe_items ri
)
insert into public.nutritional_ingredients
 (name,normalized_name,category,reference_basis_quantity,reference_basis_unit,nutrients,source_type,source_name,source_reference,notes,active)
select s.name,s.normalized_name,s.category,100,s.basis_unit,'{}'::jsonb,'manual',
 'Receita cadastrada — Recomendações Nutricionais',
 'Smoothie de Soja com Psyllium e Proteína Vegetal',
 'Cadastro inicial para compor o banco de ingredientes. Quantidade na receita: '||s.quantity||
 '. Composição nutricional não informada; preencher somente após consulta à TBCA, TACO ou rótulo/fabricante correspondente.',true
from ingredient_seed s
where not exists(select 1 from public.nutritional_ingredients n
 where lower(trim(n.name))=s.normalized_name or n.normalized_name=s.normalized_name);

update public.nutritional_simulation_items si
set ingredient_id=ni.id
from public.nutritional_simulations sim
join public.nutritional_recommendations rec on rec.id=sim.source_recommendation_id
join public.nutritional_recommendation_ingredients ri on ri.recommendation_id=rec.id
join public.nutritional_ingredients ni on lower(trim(ni.name))=lower(trim(ri.name))
where si.simulation_id=sim.id and si.ingredient_name_snapshot=ri.name
 and rec.content_type='recipe' and rec.title='Smoothie de Soja com Psyllium e Proteína Vegetal'
 and si.ingredient_id is null;

-- A simulação inicial foi criada antes da normalização do nome do segundo ingrediente.
update public.nutritional_simulation_items si
set ingredient_id=ni.id
from public.nutritional_simulations sim
join public.nutritional_ingredients ni on ni.name='Proteína isolada de soja natural, sem açúcar'
where si.simulation_id=sim.id
 and sim.title='Smoothie de Soja com Psyllium e Proteína Vegetal'
 and si.ingredient_name_snapshot='Proteína isolada de soja natural'
 and si.ingredient_id is null;

create index if not exists idx_nutritional_ingredients_normalized_name
 on public.nutritional_ingredients(normalized_name) where normalized_name is not null;
