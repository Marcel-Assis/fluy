-- Contas da equipe com usuário e senha provisória, e pessoa apagada da equipe. A conta e a marca de senha provisória ficam no Supabase Auth.
-- Quem saiu continua na tabela, porque exames e auditoria apontam para a pessoa; só some das telas.
alter table core.memberships add column removed_at timestamptz, add constraint memberships_removed_inactive check (removed_at is null or not active);

create or replace function core.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return (select jsonb_build_object(
    'name', o.name, 'brandColor', o.brand_color, 'shareCustomers', o.share_customers, 'privacyNotice', o.privacy_notice,
    'units', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'phone', u.contact_phone, 'active', u.active) order by u.active desc, u.name), '[]')
      from core.units u where u.organization_id = org),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.user_id, 'name', m.display_name, 'email', a.email, 'active', m.active, 'allUnits', m.all_units, 'signedIn', a.last_sign_in_at is not null,
        'unitIds', (select coalesce(jsonb_agg(x.unit_id), '[]') from core.membership_units x where x.organization_id = org and x.user_id = m.user_id),
        'permissions', (select coalesce(jsonb_agg(p.permission order by p.permission), '[]') from core.membership_permissions p where p.organization_id = org and p.user_id = m.user_id)
      ) order by m.active desc, m.display_name), '[]')
      from core.memberships m join auth.users a on a.id = m.user_id where m.organization_id = org and m.removed_at is null)
  ) from core.organizations o where o.id = org);
end $$;

create or replace function core.save_member(p_user uuid, p_new boolean, p_name text, p_active boolean, p_all_units boolean, p_units uuid[], p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.manage');
begin
  -- Com a trava e a regra abaixo, sempre sobra alguém administrando.
  perform 1 from core.organizations where id = org for update;
  perform core.require_permission('core.manage');
  if p_user = staff and (not p_active or not ('core.manage' = any (p_permissions))) then
    raise exception using errcode = '22023', message = 'Você não pode tirar o seu próprio acesso de administração';
  end if;
  if not p_all_units and cardinality(p_units) = 0 then
    raise exception using errcode = '22023', message = 'Escolha pelo menos uma unidade';
  end if;
  if p_new then
    -- Quem foi apagado e volta com a mesma conta reaproveita o cadastro.
    insert into core.memberships (organization_id, user_id, display_name, active, all_units) values (org, p_user, trim(p_name), p_active, p_all_units)
    on conflict (organization_id, user_id) do update set display_name = excluded.display_name, active = excluded.active, all_units = excluded.all_units, removed_at = null
      where memberships.removed_at is not null;
    if not found then raise exception using errcode = '22023', message = 'Esta pessoa já está na equipe'; end if;
  else
    update core.memberships set display_name = trim(p_name), active = p_active, all_units = p_all_units
    where organization_id = org and user_id = p_user and removed_at is null;
    if not found then raise exception using errcode = '42501', message = 'Pessoa indisponível'; end if;
  end if;
  delete from core.membership_units where organization_id = org and user_id = p_user;
  insert into core.membership_units (organization_id, user_id, unit_id) select distinct org, p_user, unnest(p_units);
  delete from core.membership_permissions where organization_id = org and user_id = p_user;
  insert into core.membership_permissions (organization_id, user_id, permission) select distinct org, p_user, unnest(p_permissions);
  perform core.audit('member', p_user, case when p_new then 'added' else 'updated' end, null,
    jsonb_build_object('active', p_active, 'all_units', p_all_units, 'permissions', p_permissions));
end $$;

-- Endereço de entrada de alguém da equipe, antes de trocar a senha ou o usuário.
-- Quem também está em outra empresa fica de fora: uma não pode mexer na conta usada na outra.
create function core.change_account(p_user uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  if p_action not in ('password_reset', 'login_changed') then
    raise exception using errcode = '22023', message = 'Operação inválida';
  end if;
  if not exists (select 1 from core.memberships where organization_id = org and user_id = p_user and removed_at is null) then
    raise exception using errcode = '42501', message = 'Pessoa indisponível';
  end if;
  if exists (select 1 from core.memberships where organization_id <> org and user_id = p_user and removed_at is null) then
    raise exception using errcode = '22023', message = 'Esta pessoa também usa o Fluy em outra clínica. Só ela pode mudar a própria senha, em "Conta"';
  end if;
  perform core.audit('member', p_user, p_action);
  return (select email from auth.users where id = p_user);
end $$;
drop function core.password_link_email(uuid);

-- Tira a pessoa da equipe. Verdadeiro se a conta não serve a mais nenhuma empresa e pode ser encerrada.
create function core.remove_member(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.manage');
begin
  perform 1 from core.organizations where id = org for update;
  perform core.require_permission('core.manage');
  if p_user = staff then
    raise exception using errcode = '22023', message = 'Você não pode apagar a sua própria conta';
  end if;
  update core.memberships set active = false, removed_at = now() where organization_id = org and user_id = p_user and removed_at is null;
  if not found then raise exception using errcode = '42501', message = 'Pessoa indisponível'; end if;
  delete from core.membership_units where organization_id = org and user_id = p_user;
  delete from core.membership_permissions where organization_id = org and user_id = p_user;
  perform core.audit('member', p_user, 'removed');
  return not exists (select 1 from core.memberships where user_id = p_user and removed_at is null);
end $$;

-- O profissional de quem foi apagado guarda o histórico, mas sai das listas e libera o nome.
alter table exams.professionals add column retired boolean not null default false, add constraint professionals_retired_inactive check (not (retired and active));
drop index exams.professionals_name_idx;
create unique index professionals_name_idx on exams.professionals (organization_id, core.name_key(name)) where not retired;
create function exams.retire_removed_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update exams.professionals set active = false, retired = true where organization_id = new.organization_id and user_id = new.user_id;
  return new;
end $$;
create trigger member_removed after update of removed_at on core.memberships
for each row when (old.removed_at is null and new.removed_at is not null) execute function exams.retire_removed_member();

create or replace function exams.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'days', days, 'businessDays', business_days, 'active', active) order by active desc, name), '[]')
      from exams.exam_types where organization_id = org),
    'professionals', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'userId', p.user_id, 'active', p.active,
        'open', (select count(*) from exams.exams e where e.organization_id = org and e.professional_id = p.id and e.stage in ('requested', 'processing'))) order by p.active desc, p.name), '[]')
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

create or replace function exams.save_professional(p_id uuid, p_name text, p_user uuid, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  result uuid := p_id;
begin
  perform core.require_permission('core.manage');
  if result is null and p_user is not null then
    select id into result from exams.professionals where organization_id = org
      and (user_id = p_user or (user_id is null and core.name_key(name) = core.name_key(p_name)))
    order by user_id nulls last limit 1;
  end if;
  if result is null then
    result := gen_random_uuid();
    insert into exams.professionals (organization_id, id, name, user_id, active) values (org, result, trim(p_name), p_user, p_active);
  else
    update exams.professionals set name = trim(p_name), user_id = coalesce(p_user, user_id), active = p_active, retired = false where organization_id = org and id = result;
    if not found then raise exception using errcode = '42501', message = 'Profissional indisponível'; end if;
  end if;
  perform core.audit('professional', result, 'saved', null, jsonb_build_object('active', p_active));
  return result;
end $$;

-- Passa os exames em aberto de quem saiu para outro profissional. Fica registrado em cada exame, como na troca de responsável.
create function exams.hand_over(p_from uuid, p_to uuid) returns integer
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
    where organization_id = org and professional_id = p_from and stage in ('requested', 'processing') returning id, stage, due_on
  loop
    total := total + 1;
    perform core.audit('exam', moved.id, 'assign', null, jsonb_build_object('stage', moved.stage, 'due_on', moved.due_on,
      'before', jsonb_build_object('professional_id', p_from)));
  end loop;
  return total;
end $$;

revoke all on function core.change_account(uuid, text), core.remove_member(uuid), exams.retire_removed_member(), exams.hand_over(uuid, uuid) from public;
grant execute on function core.change_account(uuid, text), core.remove_member(uuid), exams.hand_over(uuid, uuid) to fluy_api;
