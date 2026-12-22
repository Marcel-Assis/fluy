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
-- "own": resultados que a pessoa precisa enviar. "undone": dia marcado que passou sem ninguém dizer se o exame foi feito.
-- "unwarned": resultados prontos sem aviso ao tutor. "team": os atrasados de todos, para quem administra.
-- Com laboratório como responsável, quem cuida é quem registrou.
create function exams.claim_daily_notices() returns table (organization_id uuid, user_id uuid, day date, email text, person text, organization text,
  own jsonb, undone jsonb, unwarned jsonb, team jsonb)
language sql security definer set search_path = '' as $$
  with people as (
    select m.organization_id, m.user_id, m.all_units, m.display_name, o.name, (now() at time zone o.timezone)::date as today, a.email, g.permissions,
      g.permissions @> array['exams.view_all', 'core.manage'] as manages
    from core.memberships m join core.organizations o on o.id = m.organization_id and o.active
    join core.organization_modules x on x.organization_id = o.id and x.module = 'exams'
    join auth.users a on a.id = m.user_id
    cross join lateral (select array_agg(p.permission) as permissions from core.membership_permissions p where p.organization_id = m.organization_id and p.user_id = m.user_id) g
    where m.active and a.email is not null and 'exams.view' = any (g.permissions)
  ), relevant as (
    select w.*, e.due_on, b.name as pet, coalesce(p.name, l.name) as responsible,
      case e.stage when 'processing' then 'send' when 'requested' then 'undone' else 'unwarned' end as kind,
      coalesce(case when e.laboratory_id is null then p.user_id else e.created_by end = w.user_id, false) as mine,
      jsonb_build_object('pet', b.name, 'type', e.rule_snapshot->>'type_name', 'responsible', coalesce(p.name, l.name),
        'day', case e.stage when 'processing' then e.due_on when 'requested' then e.scheduled_on else (r.published_at at time zone o.timezone)::date end) as item
    from people w
    join core.organizations o on o.id = w.organization_id
    join exams.exams e on e.organization_id = w.organization_id
      and (w.all_units or exists (select 1 from core.membership_units u where u.organization_id = w.organization_id and u.user_id = w.user_id and u.unit_id = e.unit_id))
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    left join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
    where (e.stage = 'processing' and e.due_on <= w.today) or (e.stage = 'requested' and e.scheduled_on < w.today)
      or (e.stage = 'published' and e.notified_at is null and 'core.links' = any (w.permissions) and exams.seen_at(e, r.published_at) is null)
  ), pending as (
    select n.organization_id, n.user_id, n.today, n.email, n.display_name, n.name,
      coalesce(jsonb_agg(n.item order by n.due_on, n.pet) filter (where n.mine and n.kind = 'send'), '[]') as own,
      coalesce(jsonb_agg(n.item order by n.item->>'day', n.pet) filter (where n.mine and n.kind = 'undone'), '[]') as undone,
      coalesce(jsonb_agg(n.item order by n.item->>'day', n.pet) filter (where n.mine and n.kind = 'unwarned'), '[]') as unwarned,
      coalesce(jsonb_agg(n.item order by n.responsible, n.due_on, n.pet) filter (where n.manages and not n.mine and n.kind = 'send' and n.due_on < n.today), '[]') as team
    from relevant n group by 1, 2, 3, 4, 5, 6
  ), claimed as (
    insert into exams.daily_notices (organization_id, user_id, day)
    select n.organization_id, n.user_id, n.today from pending n where '[]' <> any (array[n.own, n.undone, n.unwarned, n.team])
    on conflict do nothing returning *
  )
  select n.organization_id, n.user_id, n.today, n.email, n.display_name, n.name, n.own, n.undone, n.unwarned, n.team
  from pending n join claimed c on c.organization_id = n.organization_id and c.user_id = n.user_id
$$;
-- O envio falhou: a próxima execução do mesmo dia tenta de novo.
create function exams.release_daily_notice(p_organization uuid, p_user uuid, p_day date) returns void
language sql security definer set search_path = '' as $$
  delete from exams.daily_notices where organization_id = p_organization and user_id = p_user and day = p_day
$$;
revoke all on function exams.claim_daily_notices(), exams.release_daily_notice(uuid, uuid, date) from public;
grant execute on function exams.claim_daily_notices(), exams.release_daily_notice(uuid, uuid, date) to fluy_api;
