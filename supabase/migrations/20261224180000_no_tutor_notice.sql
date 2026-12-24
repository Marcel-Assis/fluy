-- Por decisão do fundador em 24/12/2026, ninguém da equipe avisa o tutor: ele entra no site quando quiser.
-- O aviso diário deixa de cobrar isso. A coluna unwarned continua, sempre vazia, para a API anterior seguir funcionando.
create or replace function exams.claim_daily_notices() returns table (organization_id uuid, user_id uuid, day date, email text, person text, organization text,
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
      case when k.owed then 'send' else 'undone' end as kind,
      coalesce(case when e.laboratory_id is null then p.user_id else e.created_by end = w.user_id, false) as mine,
      jsonb_build_object('pet', b.name, 'type', e.rule_snapshot->>'type_name', 'responsible', coalesce(p.name, l.name),
        'day', case when k.owed then e.due_on else e.scheduled_on end) as item
    from people w
    join core.organizations o on o.id = w.organization_id
    join exams.exams e on e.organization_id = w.organization_id
      and (w.all_units or exists (select 1 from core.membership_units u where u.organization_id = w.organization_id and u.user_id = w.user_id and u.unit_id = e.unit_id))
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    -- Falta o resultado, ou só o laudo de um resultado que saiu com as imagens.
    cross join lateral (select (e.stage = 'processing' or e.report_pending) and e.due_on <= w.today as owed) k
    where k.owed or (e.stage = 'requested' and e.scheduled_on < w.today)
  ), pending as (
    select n.organization_id, n.user_id, n.today, n.email, n.display_name, n.name,
      coalesce(jsonb_agg(n.item order by n.due_on, n.pet) filter (where n.mine and n.kind = 'send'), '[]') as own,
      coalesce(jsonb_agg(n.item order by n.item->>'day', n.pet) filter (where n.mine and n.kind = 'undone'), '[]') as undone,
      '[]'::jsonb as unwarned,
      coalesce(jsonb_agg(n.item order by n.responsible, n.due_on, n.pet) filter (where n.manages and not n.mine and n.kind = 'send' and n.due_on < n.today), '[]') as team
    from relevant n group by 1, 2, 3, 4, 5, 6
  ), claimed as (
    insert into exams.daily_notices (organization_id, user_id, day)
    select n.organization_id, n.user_id, n.today from pending n where '[]' <> any (array[n.own, n.undone, n.team])
    on conflict do nothing returning *
  )
  select n.organization_id, n.user_id, n.today, n.email, n.display_name, n.name, n.own, n.undone, n.unwarned, n.team
  from pending n join claimed c on c.organization_id = n.organization_id and c.user_id = n.user_id
$$;
