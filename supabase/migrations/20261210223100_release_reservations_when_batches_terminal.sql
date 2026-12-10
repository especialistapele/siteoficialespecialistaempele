-- Release active reservations when every planned batch has reached a terminal state.
create or replace function public.release_simulation_reservations_after_all_batches_transferred()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status in ('transferred','rejected','quarantined','closed')
     and old.status is distinct from new.status
     and new.commercial_simulation_id is not null
     and public.is_admin()
     and not exists (
       select 1
       from public.lab_production_batches b
       where b.commercial_simulation_id = new.commercial_simulation_id
         and b.id <> new.id
         and b.status not in ('transferred','rejected','quarantined','closed')
     )
  then
    update public.commercial_material_reservations
       set status = 'released',
           released_at = now(),
           notes = concat_ws(' | ', nullif(notes,''), 'Reserva liberada após encerramento dos lotes da simulação')
     where simulation_id = new.commercial_simulation_id
       and status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_release_simulation_reservations_after_transfer on public.lab_production_batches;
create trigger trg_release_simulation_reservations_after_transfer
after update of status on public.lab_production_batches
for each row
when (new.status in ('transferred','rejected','quarantined','closed') and old.status is distinct from new.status)
execute function public.release_simulation_reservations_after_all_batches_transferred();
