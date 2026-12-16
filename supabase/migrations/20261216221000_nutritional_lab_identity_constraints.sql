create unique index if not exists uq_nutritional_ingredients_identity
on public.nutritional_ingredients (lower(normalized_name), coalesce(lower(brand),''))
where active = true and normalized_name is not null;

create unique index if not exists uq_nutritional_simulation_parent_version
on public.nutritional_simulations (parent_simulation_id,version_no)
where parent_simulation_id is not null;