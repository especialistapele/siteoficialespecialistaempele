insert into public.nutritional_reference_guidelines
(reference_type,title,population,equation_or_parameter,criteria,version,source_name,source_url,publication_year,limitations)
values
('nutrient_upper_level','Limite superior de ingestão de sódio — IOM','Adultos saudáveis','2.300 mg/dia','O sistema gera apenas um alerta de atenção quando uma porção isolada atinge ou supera este valor; não representa avaliação completa da ingestão diária.','DRI 2005','Institute of Medicine / National Academies','https://www.nationalacademies.org/publications/10490',2005,'Valor de referência populacional para adultos saudáveis; não é limite individual de refeição nem substitui avaliação clínica.')
on conflict(title,version) do nothing;