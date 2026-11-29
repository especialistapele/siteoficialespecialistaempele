-- Mantém trilha de auditoria append-only para registros do Laboratório.
do $$
declare t text;
begin
  foreach t in array array['lab_raw_materials','lab_experiments','lab_experiment_materials','lab_events','lab_evaluations','lab_evaluation_photos','lab_diary_entries'] loop
    execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.lab_write_audit_log()',t||'_audit',t);
  end loop;
end $$;
