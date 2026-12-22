-- Administração da empresa. Só quem tem core.manage. Rodam como o dono das tabelas para a API não ganhar escrita direta
-- em equipe e permissões; por isso cada uma confere a permissão primeiro e filtra a empresa por conta própria.
create unique index units_name_idx on core.units (organization_id, core.name_key(name));

create function core.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return (select jsonb_build_object(
    'name', o.name, 'brandColor', o.brand_color, 'shareCustomers', o.share_customers, 'privacyNotice', o.privacy_notice,
    'units', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'phone', u.contact_phone, 'active', u.active) order by u.active desc, u.name), '[]')
      from core.units u where u.organization_id = org),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.user_id, 'name', m.display_name, 'email', a.email, 'active', m.active, 'allUnits', m.all_units,
        'unitIds', (select coalesce(jsonb_agg(x.unit_id), '[]') from core.membership_units x where x.organization_id = org and x.user_id = m.user_id),
        'permissions', (select coalesce(jsonb_agg(p.permission order by p.permission), '[]') from core.membership_permissions p where p.organization_id = org and p.user_id = m.user_id)
      ) order by m.active desc, m.display_name), '[]')
      from core.memberships m join auth.users a on a.id = m.user_id where m.organization_id = org)
  ) from core.organizations o where o.id = org);
end $$;

create function core.save_organization(p_name text, p_brand_color text, p_share_customers boolean, p_privacy_notice text) returns void
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  update core.organizations set name = trim(p_name), brand_color = p_brand_color, share_customers = p_share_customers,
    privacy_notice = nullif(trim(p_privacy_notice), '') where id = org;
  perform core.audit('organization', org, 'updated', null, jsonb_build_object('share_customers', p_share_customers, 'privacy_notice', nullif(trim(p_privacy_notice), '')));
end $$;

create function core.save_unit(p_id uuid, p_name text, p_active boolean, p_phone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.manage');
  result uuid := coalesce(p_id, gen_random_uuid());
begin
  -- Trava a empresa para duas pessoas não desativarem as últimas unidades ao mesmo tempo.
  perform 1 from core.organizations where id = org for update;
  if p_id is null then
    insert into core.units (organization_id, id, name, contact_phone) values (org, result, trim(p_name), p_phone);
    -- Quem cria enxerga a unidade, mesmo sem acesso a todas.
    insert into core.membership_units (organization_id, user_id, unit_id) values (org, staff, result);
  else
    update core.units set name = trim(p_name), contact_phone = p_phone, active = p_active where organization_id = org and id = p_id;
    if not found then raise exception using errcode = '42501', message = 'Unidade indisponível'; end if;
    if not exists (select 1 from core.units where organization_id = org and active) then
      raise exception using errcode = '22023', message = 'A clínica precisa de pelo menos uma unidade ativa';
    end if;
  end if;
  perform core.audit('unit', result, case when p_id is null then 'created' else 'updated' end, null, jsonb_build_object('active', p_active));
  return result;
end $$;

-- Conta que já existe no Fluy, por exemplo em outra clínica.
create function core.user_by_email(p_email text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  perform core.require_permission('core.manage');
  return (select id from auth.users where lower(email) = lower(trim(p_email)) limit 1);
end $$;

-- Para gerar um link de nova senha. Quem também está em outra empresa fica de fora: uma não pode entrar na conta usada na outra.
create function core.password_link_email(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  if not exists (select 1 from core.memberships where organization_id = org and user_id = p_user and active) then
    raise exception using errcode = '42501', message = 'Pessoa indisponível';
  end if;
  if exists (select 1 from core.memberships where organization_id <> org and user_id = p_user) then
    raise exception using errcode = '22023', message = 'Esta pessoa também usa o Fluy em outra clínica e precisa trocar a senha em "Esqueci a senha"';
  end if;
  perform core.audit('member', p_user, 'password_link_issued');
  return (select email from auth.users where id = p_user);
end $$;

create function core.save_member(p_user uuid, p_new boolean, p_name text, p_active boolean, p_all_units boolean, p_units uuid[], p_permissions text[])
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
    if exists (select 1 from core.memberships where organization_id = org and user_id = p_user) then
      raise exception using errcode = '22023', message = 'Esta pessoa já está na equipe';
    end if;
    insert into core.memberships (organization_id, user_id, display_name, active, all_units) values (org, p_user, trim(p_name), p_active, p_all_units);
  else
    update core.memberships set display_name = trim(p_name), active = p_active, all_units = p_all_units where organization_id = org and user_id = p_user;
    if not found then raise exception using errcode = '42501', message = 'Pessoa indisponível'; end if;
  end if;
  delete from core.membership_units where organization_id = org and user_id = p_user;
  insert into core.membership_units (organization_id, user_id, unit_id) select distinct org, p_user, unnest(p_units);
  delete from core.membership_permissions where organization_id = org and user_id = p_user;
  insert into core.membership_permissions (organization_id, user_id, permission) select distinct org, p_user, unnest(p_permissions);
  perform core.audit('member', p_user, case when p_new then 'added' else 'updated' end, null,
    jsonb_build_object('active', p_active, 'all_units', p_all_units, 'permissions', p_permissions));
end $$;

create function exams.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'days', days, 'businessDays', business_days, 'active', active) order by active desc, name), '[]')
      from exams.exam_types where organization_id = org),
    'professionals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'userId', user_id, 'active', active) order by active desc, name), '[]')
      from exams.professionals where organization_id = org),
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

-- Mudar o prazo vale para os próximos exames; os já registrados guardam a regra da época.
create function exams.save_type(p_id uuid, p_name text, p_days integer, p_business_days boolean, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  result uuid := coalesce(p_id, gen_random_uuid());
begin
  perform core.require_permission('core.manage');
  if p_id is null then
    insert into exams.exam_types (organization_id, id, name, days, business_days) values (org, result, trim(p_name), p_days, p_business_days);
  else
    update exams.exam_types set name = trim(p_name), days = p_days, business_days = p_business_days, active = p_active
    where organization_id = org and id = p_id;
    if not found then raise exception using errcode = '42501', message = 'Tipo indisponível'; end if;
  end if;
  perform core.audit('exam_type', result, case when p_id is null then 'created' else 'updated' end, null,
    jsonb_build_object('days', p_days, 'business_days', p_business_days, 'active', p_active));
  return result;
end $$;

-- Com p_user, liga o profissional à conta dele: o que já é da pessoa, ou um de mesmo nome ainda sem conta.
create function exams.save_professional(p_id uuid, p_name text, p_user uuid, p_active boolean) returns uuid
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
    update exams.professionals set name = trim(p_name), user_id = coalesce(p_user, user_id), active = p_active where organization_id = org and id = result;
    if not found then raise exception using errcode = '42501', message = 'Profissional indisponível'; end if;
  end if;
  perform core.audit('professional', result, 'saved', null, jsonb_build_object('active', p_active));
  return result;
end $$;

create function exams.save_laboratory(p_id uuid, p_name text, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  result uuid := coalesce(p_id, gen_random_uuid());
begin
  perform core.require_permission('core.manage');
  if p_id is null then
    insert into exams.laboratories (organization_id, id, name) values (org, result, trim(p_name));
  else
    update exams.laboratories set name = trim(p_name), active = p_active where organization_id = org and id = p_id;
    if not found then raise exception using errcode = '42501', message = 'Laboratório indisponível'; end if;
  end if;
  perform core.audit('laboratory', result, 'saved', null, jsonb_build_object('active', p_active));
  return result;
end $$;

-- p_works marca que a clínica trabalha em um feriado nacional; remover a marca volta a contar como feriado.
create function exams.save_holiday(p_day date, p_description text, p_remove boolean, p_works boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  if p_works and not exists (select 1 from exams.national_holidays(extract(year from p_day)::integer) n where n.day = p_day) then
    raise exception using errcode = '22023', message = 'Não é feriado nacional';
  end if;
  if p_remove then
    delete from exams.holidays where organization_id = org and day = p_day;
  else
    insert into exams.holidays (organization_id, day, description, works) values (org, p_day, trim(p_description), p_works)
    on conflict (organization_id, day) do update set description = excluded.description, works = excluded.works;
  end if;
  perform core.audit('holiday', org, case when p_remove then 'removed' else 'saved' end, null, jsonb_build_object('day', p_day, 'works', p_works));
end $$;

revoke all on all functions in schema core, exams from public;
grant execute on function core.administration(), core.save_organization(text, text, boolean, text), core.save_unit(uuid, text, boolean, text), core.password_link_email(uuid), core.user_by_email(text),
  core.save_member(uuid, boolean, text, boolean, boolean, uuid[], text[]), exams.administration(), exams.save_type(uuid, text, integer, boolean, boolean),
  exams.save_professional(uuid, text, uuid, boolean), exams.save_laboratory(uuid, text, boolean), exams.save_holiday(date, text, boolean, boolean) to fluy_api;
