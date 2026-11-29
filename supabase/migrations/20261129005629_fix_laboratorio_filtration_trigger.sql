-- Corrige a agenda automática: avaliações dependem da linha do experimento já existir.
create or replace function public.lab_schedule_evaluations_after_filtration()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.filtration_at is not null and (tg_op = 'INSERT' or old.filtration_at is distinct from new.filtration_at) then
    update public.lab_experiments
       set rest_started_at = new.filtration_at,
           status = case when status = 'archived' then status else 'resting' end
     where id = new.id;
    insert into public.lab_evaluations (experiment_id, day_after_filtration, due_date)
    values
      (new.id, 7, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 7),
      (new.id, 14, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 14),
      (new.id, 21, (new.filtration_at at time zone 'America/Sao_Paulo')::date + 21)
    on conflict (experiment_id, day_after_filtration)
    do update set due_date = excluded.due_date, status = 'pending', evaluated_at = null;
  end if;
  return null;
end;
$$;
drop trigger if exists lab_experiments_schedule_evaluations on public.lab_experiments;
create trigger lab_experiments_schedule_evaluations
after insert or update of filtration_at on public.lab_experiments
for each row execute function public.lab_schedule_evaluations_after_filtration();
