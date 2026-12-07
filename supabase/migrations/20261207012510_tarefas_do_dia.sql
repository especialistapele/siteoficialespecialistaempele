create table if not exists public.admin_tasks (id uuid primary key default gen_random_uuid(), title text not null check (length(btrim(title)) > 0), description text, responsible text, task_date date not null default current_date, is_completed boolean not null default false, completed_at timestamptz, created_by uuid not null references auth.users(id), updated_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz, seed_key text unique);
create index if not exists admin_tasks_date_active_idx on public.admin_tasks (task_date, is_completed, created_at) where deleted_at is null;
create table if not exists public.admin_task_history (id uuid primary key default gen_random_uuid(), task_id uuid not null references public.admin_tasks(id), event_type text not null check (event_type in ('created','updated','completed','reopened','deleted')), task_snapshot jsonb not null default '{}'::jsonb, event_by uuid references auth.users(id), event_at timestamptz not null default now());
create index if not exists admin_task_history_task_idx on public.admin_task_history (task_id, event_at desc);
alter table public.admin_tasks enable row level security;
alter table public.admin_task_history enable row level security;
drop policy if exists admin_tasks_select_admin on public.admin_tasks;
create policy admin_tasks_select_admin on public.admin_tasks for select to authenticated using ((select public.is_admin()));
drop policy if exists admin_tasks_insert_admin on public.admin_tasks;
create policy admin_tasks_insert_admin on public.admin_tasks for insert to authenticated with check ((select public.is_admin()) and created_by = (select auth.uid()));
drop policy if exists admin_tasks_update_admin on public.admin_tasks;
create policy admin_tasks_update_admin on public.admin_tasks for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists admin_tasks_history_select_admin on public.admin_task_history;
create policy admin_tasks_history_select_admin on public.admin_task_history for select to authenticated using ((select public.is_admin()));
drop policy if exists admin_tasks_history_insert_admin on public.admin_task_history;
create policy admin_tasks_history_insert_admin on public.admin_task_history for insert to authenticated with check ((select public.is_admin()) and event_by = (select auth.uid()));
grant select, insert, update on public.admin_tasks to authenticated;
grant select, insert on public.admin_task_history to authenticated;
insert into public.admin_tasks (title, description, responsible, task_date, created_by, seed_key)
select seed.title, seed.description, seed.responsible, date '2026-12-07', admin.id, seed.seed_key
from public.profiles admin
cross join (values
  ('Fórmula da Isabel', E'Entrar em contato com a farmácia e encaminhar a fórmula para manipulação.\n\nFórmula:\n• Ácido tranexâmico 10%\n• Ácido kójico 5%\n• Niacinamida 3%\n• Gel-creme, 30 g', 'Farmácia Fórmula do Rio', 'tarefas-iniciais-2026-12-07-isabel'),
  ('Fórmula da Priscila', E'Encaminhar a fórmula da Priscila para manipulação.\n\nFórmula:\n• Ácido tranexâmico 10%\n• Ácido kójico 6%\n• Niacinamida 3%\n• Gel-creme, 30 g', 'Farmácia Arte Manipulação', 'tarefas-iniciais-2026-12-07-priscila'),
  ('Fórmula da Naomi Cubas', E'Verificar a fórmula e confirmar a possibilidade de manipulação.\n\nFórmula:\n• Ácido azelaico 15%\n• Niacinamida 5%\n• Ácido glicólico 3%\n• Gel-creme, 40 g', 'Farmácia Arte Manipulação — unidade de Araruama', 'tarefas-iniciais-2026-12-07-naomi-formula'),
  ('Materiais da Naomi Cubas', 'Notificar Naomi informando que os materiais já estão cadastrados no portal e perguntar se ela deseja recebê-los por esse meio.', null, 'tarefas-iniciais-2026-12-07-naomi-materiais'),
  ('Cobrança da Luciana', 'A partir de 20/12/2026, cobrar R$ 40,00 referentes ao produto que Luciana comprou.', null, 'tarefas-iniciais-2026-12-07-luciana')
) as seed(title, description, responsible, seed_key)
where admin.role = 'admin'
order by admin.created_at
limit 1
on conflict (seed_key) do nothing;

insert into public.admin_task_history (task_id, event_type, task_snapshot, event_by)
select t.id, 'created', to_jsonb(t), t.created_by
from public.admin_tasks t
where t.seed_key like 'tarefas-iniciais-2026-12-07-%'
and not exists (
  select 1 from public.admin_task_history h
  where h.task_id = t.id and h.event_type = 'created'
);
