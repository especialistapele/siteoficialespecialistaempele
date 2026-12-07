update public.lab_formulation_ingredients i
set raw_material_id=m.id
from public.lab_formulations f
join public.lab_raw_materials m on lower(m.name)=lower('Manteiga de Cupuaçu')
where i.formulation_id=f.id
  and f.code='FORM-MUNCL-20261207'
  and f.version=1
  and i.ingredient_name_snapshot='Manteiga de cupuaçu'
  and i.raw_material_id is null;