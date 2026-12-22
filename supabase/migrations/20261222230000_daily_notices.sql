-- Aviso diário por e-mail. Uma linha por pessoa e dia, para ninguém receber duas vezes.
create table exams.daily_notices (
  organization_id uuid not null,
  user_id uuid not null,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id, day),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id)
);
alter table exams.daily_notices enable row level security;
alter table exams.daily_notices force row level security;
revoke all on exams.daily_notices from public;

-- Chamada só pela tarefa diária, sem ninguém da equipe conectado; por isso passa por todas as empresas. Não devolve tutor nem celular.
-- "own": o que a pessoa precisa enviar. "team": os atrasados de todos, para quem administra.
create function exams.claim_daily_notices() returns table (organization_id uuid, user_id uuid, day date, email text, person text, organization text, own jsonb, team jsonb)
language sql security definer set search_path = '' as $$
  with people as (
    select m.organization_id, m.user_id, m.all_units, m.display_name, o.name, (now() at time zone o.timezone)::date as today, a.email,
      exists (select 1 from core.membership_permissions p where p.organization_id = m.organization_id and p.user_id = m.user_id and p.permission = 'exams.view_all')
        and exists (select 1 from core.membership_permissions p where p.organization_id = m.organization_id and p.user_id = m.user_id and p.permission = 'core.manage') as manages
    from core.memberships m join core.organizations o on o.id = m.organization_id and o.active
    join core.organization_modules x on x.organization_id = o.id and x.module = 'exams'
    join auth.users a on a.id = m.user_id
    where m.active and a.email is not null
      and exists (select 1 from core.membership_permissions p where p.organization_id = m.organization_id and p.user_id = m.user_id and p.permission = 'exams.view')
  ), pending as (
    select w.organization_id, w.user_id, w.today, w.email, w.display_name, w.name,
      coalesce(jsonb_agg(i.item order by e.due_on, b.name) filter (where p.user_id = w.user_id), '[]') as own,
      coalesce(jsonb_agg(i.item order by coalesce(p.name, l.name), e.due_on, b.name) filter (where w.manages and e.due_on < w.today and p.user_id is distinct from w.user_id), '[]') as team
    from people w
    join exams.exams e on e.organization_id = w.organization_id and e.stage = 'processing' and e.due_on <= w.today
      and (w.all_units or exists (select 1 from core.membership_units u where u.organization_id = w.organization_id and u.user_id = w.user_id and u.unit_id = e.unit_id))
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    cross join lateral (select jsonb_build_object('pet', b.name, 'type', e.rule_snapshot->>'type_name', 'dueOn', e.due_on, 'responsible', coalesce(p.name, l.name)) as item) i
    group by 1, 2, 3, 4, 5, 6
  ), claimed as (
    insert into exams.daily_notices (organization_id, user_id, day)
    select n.organization_id, n.user_id, n.today from pending n where n.own <> '[]' or n.team <> '[]'
    on conflict do nothing returning *
  )
  select n.organization_id, n.user_id, n.today, n.email, n.display_name, n.name, n.own, n.team
  from pending n join claimed c on c.organization_id = n.organization_id and c.user_id = n.user_id
$$;
-- O envio falhou: a próxima execução do mesmo dia tenta de novo.
create function exams.release_daily_notice(p_organization uuid, p_user uuid, p_day date) returns void
language sql security definer set search_path = '' as $$
  delete from exams.daily_notices where organization_id = p_organization and user_id = p_user and day = p_day
$$;
revoke all on function exams.claim_daily_notices(), exams.release_daily_notice(uuid, uuid, date) from public;
grant execute on function exams.claim_daily_notices(), exams.release_daily_notice(uuid, uuid, date) to fluy_api;
