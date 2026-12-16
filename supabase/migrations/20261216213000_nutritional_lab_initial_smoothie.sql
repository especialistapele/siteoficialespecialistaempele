with source_recipe as (
  select r.*,c.name as category_name
  from public.nutritional_recommendations r
  left join public.nutritional_categories c on c.id=r.category_id
  where r.content_type='recipe' and r.title='Smoothie de Soja com Psyllium e Proteína Vegetal'
  order by r.created_at
  limit 1
), new_simulation as (
  insert into public.nutritional_simulations
    (title,category_id,source_recommendation_id,version_no,status,description,preparation_method,servings,source_recipe_snapshot,calculation_result,ingredient_sources_snapshot,notes)
  select
    r.title,r.category_id,r.id,1,'draft',r.description,r.preparation_method,1,
    jsonb_build_object('id',r.id,'title',r.title,'category_id',r.category_id,'description',r.description,'preparation_method',r.preparation_method,'image_path',r.image_path,
      'ingredients',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity,'sort_order',i.sort_order) order by i.sort_order) from public.nutritional_recommendation_ingredients i where i.recommendation_id=r.id),'[]'::jsonb)),
    '{}'::jsonb,'[]'::jsonb,
    'Simulação inicial de referência. As faixas de quantidade permanecem sem valor numérico até revisão manual; não calcular sem dados nutricionais identificados.'
  from source_recipe r
  where not exists(select 1 from public.nutritional_simulations s where s.source_recommendation_id=r.id and s.title=r.title)
  returning id
)
insert into public.nutritional_simulation_items
  (simulation_id,ingredient_name_snapshot,quantity,unit,raw_quantity,sort_order)
select s.id,x.name,x.quantity,x.unit,x.raw_quantity,x.sort_order
from new_simulation s
cross join (values
  ('Bebida de soja sem açúcar',200::numeric,'ml','200 ml',1),
  ('Proteína isolada de soja natural',null::numeric,null::text,'15 a 20 g',2),
  ('Psyllium puro',null::numeric,null::text,'2 a 3 g',3)
) as x(name,quantity,unit,raw_quantity,sort_order);