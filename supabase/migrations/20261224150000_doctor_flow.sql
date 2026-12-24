-- Fluxo do médico: resultado só com imagens, laudo que vem depois, recado ao tutor, anotação da equipe e histórico do exame.

-- Sem PDF, a versão tem só imagens. O recado vale para a versão e o tutor o lê junto do resultado.
alter table exams.report_versions alter column object_key drop not null, alter column checksum drop not null, alter column bytes drop not null,
  add column message text check (length(trim(message)) between 1 and 500),
  add constraint report_versions_file_check check (num_nonnulls(object_key, checksum, bytes) in (0, 3));
-- report_pending: as imagens já saíram, e o laudo ainda é esperado; o exame continua cobrando o prazo.
-- note: anotação da equipe, que o tutor não vê.
alter table exams.exams add column report_pending boolean not null default false,
  add column note text check (length(trim(note)) between 1 and 240),
  add constraint exams_report_pending_check check (not report_pending or stage = 'published');
grant update (report_pending, note) on exams.exams to fluy_api;
grant update (message) on exams.report_versions to fluy_api;

create or replace function exams.add_report(p_exam uuid, p_checksum bytea, p_bytes bigint) returns table (id uuid, object_key text)
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('exams.publish');
  file uuid := gen_random_uuid();
  path text;
  exam_stage text;
begin
  -- Trava o exame para que dois envios ao mesmo tempo não disputem o número da versão.
  select e.stage into exam_stage from exams.exams e where e.organization_id = org and e.id = p_exam for update;
  if not found then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
  if exam_stage not in ('processing', 'published') then
    raise exception using errcode = '22023', message = 'O exame precisa estar feito antes de receber o laudo';
  end if;
  -- Sem arquivo, a versão recebe só imagens.
  path := case when p_checksum is not null then org || '/' || p_exam || '/' || file || '.pdf' end;
  insert into exams.report_versions (organization_id, id, exam_id, number, object_key, checksum, bytes, verified_at, created_by)
  values (org, file, p_exam, (select coalesce(max(v.number), 0) + 1 from exams.report_versions v where v.organization_id = org and v.exam_id = p_exam),
    path, p_checksum, p_bytes, now(), staff);
  return query select file, path;
end $$;

-- Os dois últimos campos são opcionais, para a API anterior continuar funcionando durante a publicação.
drop function exams.publish_report(uuid, bigint, uuid, text);
create function exams.publish_report(p_exam uuid, p_expected bigint, p_report uuid, p_reason text default null,
  p_message text default null, p_pending boolean default false) returns bigint
language plpgsql set search_path = '' as $$
declare
  e exams.exams%rowtype;
  why text := nullif(trim(p_reason), '');
  has_file boolean;
begin
  perform core.require_permission('exams.publish');
  e := exams.lock_exam(p_exam, p_expected);
  if e.stage not in ('processing', 'published') then
    raise exception using errcode = '22023', message = 'O exame ainda não pode ser publicado';
  end if;
  if e.stage = 'published' and why is null then
    raise exception using errcode = '22023', message = 'Informe o motivo da substituição';
  end if;
  select object_key is not null into has_file from exams.report_versions where organization_id = e.organization_id and id = p_report and exam_id = e.id
    and state = 'staged' and verified_at is not null for update;
  if not found or exists (select 1 from exams.attachments where organization_id = e.organization_id
    and report_version_id = p_report and verified_at is null) then
    raise exception using errcode = '22023', message = 'O laudo ou uma imagem ainda não foi verificado';
  end if;
  if not has_file and not exists (select 1 from exams.attachments where organization_id = e.organization_id and report_version_id = p_report) then
    raise exception using errcode = '22023', message = 'Envie o laudo ou pelo menos uma imagem';
  end if;
  if has_file and p_pending then
    raise exception using errcode = '22023', message = 'O laudo já está neste resultado';
  end if;
  update exams.report_versions set state = 'withdrawn', withdrawn_at = now()
  where organization_id = e.organization_id and exam_id = e.id and state = 'published';
  update exams.report_versions set state = 'published', published_at = now(), message = nullif(trim(p_message), '')
  where organization_id = e.organization_id and id = p_report;
  update exams.exams set stage = 'published', report_pending = coalesce(p_pending, false), notified_at = null,
    -- A anotação falava do que faltava; ela continua no histórico.
    note = case when p_pending then note end, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  perform core.audit('exam', e.id, case when e.stage = 'published' then 'report_replaced' else 'published' end, why,
    jsonb_build_object('report_version_id', p_report, 'pending', coalesce(p_pending, false)));
  return e.version + 1;
end $$;
revoke all on function exams.publish_report(uuid, bigint, uuid, text, text, boolean) from public;
grant execute on function exams.publish_report(uuid, bigint, uuid, text, text, boolean) to fluy_api;

create or replace function exams.withdraw_report(p_exam uuid, p_expected bigint, p_reason text) returns bigint
language plpgsql set search_path = '' as $$
declare e exams.exams%rowtype;
begin
  perform core.require_permission('exams.publish');
  if nullif(trim(p_reason), '') is null then
    raise exception using errcode = '22023', message = 'Informe o motivo';
  end if;
  e := exams.lock_exam(p_exam, p_expected);
  if e.stage <> 'published' then raise exception using errcode = '22023', message = 'Não há laudo publicado'; end if;
  update exams.report_versions set state = 'withdrawn', withdrawn_at = now()
  where organization_id = e.organization_id and exam_id = e.id and state = 'published';
  update exams.exams set stage = 'processing', report_pending = false, notified_at = null, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  perform core.audit('exam', e.id, 'report_withdrawn', trim(p_reason));
  return e.version + 1;
end $$;

create or replace function exams.change_exam(p_exam uuid, p_expected bigint, p_command jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  before exams.exams%rowtype;
  pet_name text := nullif(trim(p_command->>'pet'), '');
  new_type uuid := (p_command->>'type_id')::uuid;
  old_pet text;
  found_pet uuid;
  e exams.exams%rowtype;
  kind text := p_command->>'kind';
  why text := nullif(trim(p_command->>'reason'), '');
  d date := (p_command->>'date')::date;
  today date;
begin
  perform core.require_permission('exams.manage');
  e := exams.lock_exam(p_exam, p_expected);
  before := e;
  select (now() at time zone o.timezone)::date into today from core.organizations o where o.id = e.organization_id;
  -- Com o laudo pendente, ainda dá para mudar o prazo, passar adiante e anotar.
  if e.stage = 'cancelled' or (e.stage = 'published' and not (e.report_pending and kind in ('reschedule', 'assign', 'note'))) then
    raise exception using errcode = '22023', message = 'Este exame já foi encerrado';
  end if;
  if kind in ('correct', 'cancel') and why is null then
    raise exception using errcode = '22023', message = 'Informe o motivo';
  end if;
  case kind
    when 'perform' then
      if e.performed_on is not null or d is null or d < e.requested_on or d > today then
        raise exception using errcode = '22023', message = 'Data de realização inválida';
      end if;
      e.performed_on := d;
      e.rule_snapshot := e.rule_snapshot || jsonb_build_object('holidays', exams.holidays_from(e.organization_id, d));
      e.due_on := exams.compute_due(d, (e.rule_snapshot->>'days')::integer, (e.rule_snapshot->>'business_days')::boolean, e.rule_snapshot->'holidays');
      e.original_due_on := e.due_on;
      -- Quem marcou, se faz exames; senão, o responsável.
      select p.id into e.performer_professional_id from exams.professionals p
      where p.organization_id = e.organization_id and p.user_id = core.current_staff() and p.active order by p.name limit 1;
      if e.performer_professional_id is null then
        e.performer_professional_id := e.professional_id;
        e.performer_laboratory_id := e.laboratory_id;
      end if;
      e.stage := 'processing';
    when 'reschedule' then
      if e.performed_on is null or d is null or d < today then
        raise exception using errcode = '22023', message = 'A nova previsão precisa ser de hoje em diante';
      end if;
      e.due_on := d;
    when 'schedule' then
      if e.stage <> 'requested' or d is null or d < today or d > today + 365 then
        raise exception using errcode = '22023', message = 'A data marcada precisa ser de hoje em diante, em até um ano';
      end if;
      e.scheduled_on := d;
    when 'correct' then
      if pet_name is not null then
        select name into old_pet from core.beneficiaries where organization_id = e.organization_id and id = e.beneficiary_id;
        select id into found_pet from core.beneficiaries where organization_id = e.organization_id and customer_id = e.customer_id
          and core.name_key(name) = core.name_key(pet_name) order by id = e.beneficiary_id desc, created_at limit 1;
        if found_pet is not null and found_pet <> e.beneficiary_id then
          e.beneficiary_id := found_pet;
        elsif pet_name <> old_pet and (found_pet is not null
          or not exists (select 1 from exams.exams o where o.organization_id = e.organization_id and o.beneficiary_id = e.beneficiary_id and o.id <> e.id)) then
          -- Pet só deste exame, ou só a grafia mudou: conserta o nome em vez de deixar um pet que não existe.
          update core.beneficiaries set name = pet_name where organization_id = e.organization_id and id = e.beneficiary_id;
        elsif pet_name <> old_pet then
          insert into core.beneficiaries (organization_id, customer_id, name) values (e.organization_id, e.customer_id, pet_name) returning id into e.beneficiary_id;
        end if;
      end if;
      if new_type is not null and new_type <> e.type_id then
        e.type_id := new_type;
        select e.rule_snapshot || jsonb_build_object('type_name', t.name, 'days', coalesce(r.days, t.days), 'business_days', coalesce(r.business_days, t.business_days))
        into e.rule_snapshot from exams.exam_types t left join exams.exam_rules r on r.organization_id = t.organization_id and r.type_id = t.id
          and r.professional_id is not distinct from e.professional_id and r.laboratory_id is not distinct from e.laboratory_id
        where t.organization_id = e.organization_id and t.id = new_type and t.active;
        if not found then raise exception using errcode = '22023', message = 'Tipo de exame indisponível'; end if;
      end if;
      if e.performed_on is not null then
        if d > today or d < today - 365 then
          raise exception using errcode = '22023', message = 'A data do exame precisa ser de hoje ou do último ano';
        end if;
        e.performed_on := coalesce(d, e.performed_on);
        e.requested_on := least(e.requested_on, e.performed_on);
        if e.performed_on <> before.performed_on or e.type_id <> before.type_id then
          e.rule_snapshot := e.rule_snapshot || jsonb_build_object('holidays', exams.holidays_from(e.organization_id, e.performed_on));
          e.due_on := exams.compute_due(e.performed_on, (e.rule_snapshot->>'days')::integer, (e.rule_snapshot->>'business_days')::boolean, e.rule_snapshot->'holidays');
          e.original_due_on := e.due_on;
        end if;
      end if;
    when 'assign' then
      e.professional_id := (p_command->>'professional_id')::uuid;
      e.laboratory_id := (p_command->>'laboratory_id')::uuid;
      perform exams.check_responsible(e.professional_id, e.laboratory_id);
    when 'note' then
      if not p_command ? 'note' then raise exception using errcode = '22023', message = 'Dados inválidos'; end if;
    when 'cancel' then e.stage := 'cancelled';
    else raise exception using errcode = '22023', message = 'Operação inválida';
  end case;
  -- A anotação pode acompanhar a mudança de prazo ou de responsável. Vazia, ela sai.
  if p_command ? 'note' then e.note := nullif(trim(p_command->>'note'), ''); end if;
  update exams.exams set note = e.note, beneficiary_id = e.beneficiary_id, type_id = e.type_id, rule_snapshot = e.rule_snapshot,
    requested_on = e.requested_on, scheduled_on = e.scheduled_on, performed_on = e.performed_on, original_due_on = e.original_due_on, due_on = e.due_on, stage = e.stage,
    professional_id = e.professional_id, laboratory_id = e.laboratory_id,
    performer_professional_id = e.performer_professional_id, performer_laboratory_id = e.performer_laboratory_id, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  -- O que mudou fica registrado com o valor anterior.
  perform core.audit('exam', e.id, kind, why, jsonb_build_object('stage', e.stage, 'due_on', e.due_on)
    || case when e.note is distinct from before.note then jsonb_build_object('note', e.note) else '{}' end
    || case when kind in ('correct', 'assign', 'reschedule', 'schedule') then jsonb_build_object('before', jsonb_build_object('pet', old_pet, 'beneficiary_id', before.beneficiary_id,
      'type_id', before.type_id, 'performed_on', before.performed_on, 'scheduled_on', before.scheduled_on, 'due_on', before.due_on,
      'professional_id', before.professional_id, 'laboratory_id', before.laboratory_id)) else '{}' end);
  return e.version + 1;
end $$;

create or replace function exams.portal_exams(p_session_hash bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select * into s from core.session_customer(p_session_hash);
  if not found then raise exception using errcode = '42501', message = 'Acesso negado'; end if;
  insert into core.access_events (organization_id, link_id, event) values (s.organization_id, s.link_id, 'viewed');
  return (
    select jsonb_build_object('organization', o.name, 'brand_color', o.brand_color, 'privacy_notice', o.privacy_notice, 'today', (now() at time zone o.timezone)::date)
    from core.organizations o where o.id = s.organization_id
  ) || jsonb_build_object('exams', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'pet', b.name, 'unit', u.name, 'unit_phone', u.contact_phone, 'type', e.rule_snapshot->>'type_name', 'stage', e.stage,
      'requested_on', e.requested_on, 'scheduled_on', e.scheduled_on, 'performed_on', e.performed_on, 'due_on', e.due_on, 'published_at', r.published_at, 'report_id', r.id,
      'has_report', r.object_key is not null, 'report_pending', e.report_pending, 'message', r.message,
      'image_ids', (select coalesce(jsonb_agg(a.id order by a.position), '[]') from exams.attachments a
        where a.organization_id = r.organization_id and a.report_version_id = r.id)
    ) order by e.requested_on desc, e.created_at desc), '[]')
    from exams.exams e
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    join core.units u on u.organization_id = e.organization_id and u.id = e.unit_id
    left join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
    where e.organization_id = s.organization_id and e.customer_id = s.customer_id and e.stage <> 'cancelled'
      and (s.only_staff is null or e.created_by = s.only_staff
        or e.professional_id in (select exams.professionals_of(s.organization_id, s.only_staff))
        or e.performer_professional_id in (select exams.professionals_of(s.organization_id, s.only_staff)))
  ));
end $$;

create or replace function exams.portal_file(p_session_hash bytea, p_file uuid) returns table (object_key text, media_type text)
language sql stable security definer set search_path = '' as $$
  with published as (
    select r.organization_id, r.id, r.object_key
    from core.session_customer(p_session_hash) s
    join exams.exams e on e.organization_id = s.organization_id and e.customer_id = s.customer_id and e.stage = 'published'
      and (s.only_staff is null or e.created_by = s.only_staff
        or e.professional_id in (select exams.professionals_of(s.organization_id, s.only_staff))
        or e.performer_professional_id in (select exams.professionals_of(s.organization_id, s.only_staff)))
    join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
  )
  select p.object_key, 'application/pdf' from published p where p.id = p_file and p.object_key is not null
  union all
  select a.object_key, a.media_type from published p
  join exams.attachments a on a.organization_id = p.organization_id and a.report_version_id = p.id where a.id = p_file
$$;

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
      case when k.owed then 'send' when e.stage = 'requested' then 'undone' else 'unwarned' end as kind,
      coalesce(case when e.laboratory_id is null then p.user_id else e.created_by end = w.user_id, false) as mine,
      jsonb_build_object('pet', b.name, 'type', e.rule_snapshot->>'type_name', 'responsible', coalesce(p.name, l.name),
        'day', case when k.owed then e.due_on when e.stage = 'requested' then e.scheduled_on else (r.published_at at time zone o.timezone)::date end) as item
    from people w
    join core.organizations o on o.id = w.organization_id
    join exams.exams e on e.organization_id = w.organization_id
      and (w.all_units or exists (select 1 from core.membership_units u where u.organization_id = w.organization_id and u.user_id = w.user_id and u.unit_id = e.unit_id))
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    left join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
    -- Falta o resultado, ou só o laudo de um resultado que saiu com as imagens.
    cross join lateral (select (e.stage = 'processing' or e.report_pending) and e.due_on <= w.today as owed) k
    where k.owed or (e.stage = 'requested' and e.scheduled_on < w.today)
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

-- O que aconteceu com o exame, do mais recente ao mais antigo. As políticas de acesso decidem quais exames a pessoa vê.
create function exams.exam_history(p_exam uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform 1 from exams.exams e where e.organization_id = org and e.id = p_exam;
  if not found then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'at', a.created_at, 'person', m.display_name, 'reason', a.reason,
      'note', a.metadata->>'note', 'due_on', case when a.action in ('perform', 'reschedule') then a.metadata->>'due_on' end,
      'pending', coalesce((a.metadata->>'pending')::boolean, false)) order by a.created_at desc), '[]')
    from core.audit_events a join core.memberships m on m.organization_id = a.organization_id and m.user_id = a.user_id
    where a.organization_id = org and ((a.entity_type = 'exam' and a.entity_id = p_exam)
      or (a.entity_type = 'customer' and a.action = 'notified' and a.metadata->>'exam_id' = p_exam::text
        and a.entity_id = (select e.customer_id from exams.exams e where e.organization_id = org and e.id = p_exam))));
end $$;
revoke all on function exams.exam_history(uuid) from public;
grant execute on function exams.exam_history(uuid) to fluy_api;

-- Quem sai da equipe também passa adiante o laudo que ficou devendo.
create or replace function exams.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'days', days, 'businessDays', business_days, 'active', active) order by active desc, name), '[]')
      from exams.exam_types where organization_id = org),
    'professionals', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'userId', p.user_id, 'active', p.active,
        'open', (select count(*) from exams.exams e where e.organization_id = org and e.professional_id = p.id and (e.stage in ('requested', 'processing') or e.report_pending))) order by p.active desc, p.name), '[]')
      from exams.professionals p where p.organization_id = org and not p.retired),
    'laboratories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active) order by active desc, name), '[]')
      from exams.laboratories where organization_id = org),
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'description', d.description, 'national', d.national, 'works', d.works) order by d.day), '[]') from (
      select h.day, h.description, false as national, false as works from exams.holidays h where h.organization_id = org and not h.works
      union all
      select n.day, n.description, true, h.day is not null
      from generate_series(extract(year from now())::integer, extract(year from now())::integer + 1) y, exams.national_holidays(y) n
      left join exams.holidays h on h.organization_id = org and h.day = n.day
      where (h.day is null or h.works) and n.day between current_date and current_date + 365) d));
end $$;

create or replace function exams.hand_over(p_from uuid, p_to uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  moved record;
  total integer := 0;
begin
  perform core.require_permission('core.manage');
  if p_from is null or p_from = p_to then raise exception using errcode = '22023', message = 'Escolha outro profissional'; end if;
  perform exams.check_responsible(p_to, null);
  for moved in
    update exams.exams set professional_id = p_to, version = version + 1, updated_at = now()
    where organization_id = org and professional_id = p_from and (stage in ('requested', 'processing') or report_pending) returning id, stage, due_on
  loop
    total := total + 1;
    perform core.audit('exam', moved.id, 'assign', null, jsonb_build_object('stage', moved.stage, 'due_on', moved.due_on,
      'before', jsonb_build_object('professional_id', p_from)));
  end loop;
  return total;
end $$;
