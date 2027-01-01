-- Retém os hashes operacionais apenas pelo tempo necessário à deduplicação e estimativa.
alter table public.showroom_visit_events
  alter column visitor_hash drop not null;

comment on column public.showroom_visit_events.dedupe_hash is
  'HMAC temporário para deduplicação; substituído por valor não identificável após 48 horas.';
comment on column public.showroom_visit_events.visitor_hash is
  'HMAC diário IP+navegador; removido após 90 dias. Não armazena IP nem agente em texto.';

select cron.schedule(
  'showroom-visit-hash-retention',
  '17 6 * * *',
  $job$
    update public.showroom_visit_events
       set dedupe_hash = 'expired-' || id::text
     where viewed_at < now() - interval '48 hours'
       and dedupe_hash not like 'expired-%';

    update public.showroom_visit_events
       set visitor_hash = null
     where viewed_at < now() - interval '90 days'
       and visitor_hash is not null;
  $job$
);
