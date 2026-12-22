-- Módulo de exames. Usa o núcleo; o núcleo não conhece este módulo.
create schema exams;
revoke all on schema exams from public;
alter default privileges in schema exams revoke execute on functions from public;

create table exams.professionals (
  organization_id uuid not null references core.organizations(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  user_id uuid,
  active boolean not null default true,
  primary key (organization_id, id),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id)
);
create unique index professionals_name_idx on exams.professionals (organization_id, core.name_key(name));
create index professionals_user_idx on exams.professionals (organization_id, user_id);
create table exams.laboratories (
  organization_id uuid not null references core.organizations(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  active boolean not null default true,
  primary key (organization_id, id)
);
create unique index laboratories_name_idx on exams.laboratories (organization_id, core.name_key(name));
create table exams.exam_types (
  organization_id uuid not null references core.organizations(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  days integer not null check (days between 0 and 365),
  business_days boolean not null default false,
  active boolean not null default true,
  primary key (organization_id, id)
);
create unique index exam_types_name_idx on exams.exam_types (organization_id, core.name_key(name));
-- Prazo diferente para um profissional ou laboratório específico.
create table exams.exam_rules (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  type_id uuid not null,
  professional_id uuid,
  laboratory_id uuid,
  days integer not null check (days between 0 and 365),
  business_days boolean not null default false,
  primary key (organization_id, id),
  foreign key (organization_id, type_id) references exams.exam_types (organization_id, id),
  foreign key (organization_id, professional_id) references exams.professionals (organization_id, id),
  foreign key (organization_id, laboratory_id) references exams.laboratories (organization_id, id),
  check (num_nonnulls(professional_id, laboratory_id) = 1),
  unique nulls not distinct (organization_id, type_id, professional_id, laboratory_id)
);
create table exams.holidays (
  organization_id uuid not null references core.organizations(id),
  day date not null,
  description text not null default '',
  -- Verdadeiro em feriado nacional em que a clínica trabalha.
  works boolean not null default false,
  primary key (organization_id, day)
);

create table exams.exams (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  unit_id uuid not null,
  customer_id uuid not null,
  beneficiary_id uuid not null,
  type_id uuid not null,
  -- Responsável por enviar o resultado; o prazo é dele.
  professional_id uuid,
  laboratory_id uuid,
  -- Quem fez o exame, conhecido só depois de feito.
  performer_professional_id uuid,
  performer_laboratory_id uuid,
  created_by uuid not null,
  requested_on date not null,
  -- Dia combinado de um exame ainda não feito.
  scheduled_on date,
  performed_on date,
  original_due_on date,
  due_on date,
  -- Prazo, feriados e nome do tipo no momento do registro: mudar a regra depois não altera exames antigos.
  rule_snapshot jsonb not null check (jsonb_typeof(rule_snapshot) = 'object'),
  stage text not null check (stage in ('requested', 'processing', 'published', 'cancelled')),
  -- Quando a equipe confirmou que avisou o tutor do resultado que está no ar.
  notified_at timestamptz,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, unit_id) references core.units (organization_id, id),
  foreign key (organization_id, beneficiary_id, customer_id) references core.beneficiaries (organization_id, id, customer_id),
  foreign key (organization_id, type_id) references exams.exam_types (organization_id, id),
  foreign key (organization_id, professional_id) references exams.professionals (organization_id, id),
  foreign key (organization_id, laboratory_id) references exams.laboratories (organization_id, id),
  foreign key (organization_id, performer_professional_id) references exams.professionals (organization_id, id),
  foreign key (organization_id, performer_laboratory_id) references exams.laboratories (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id),
  check (num_nonnulls(professional_id, laboratory_id) = 1),
  check (num_nonnulls(performer_professional_id, performer_laboratory_id) = num_nonnulls(performed_on)),
  check (num_nonnulls(performed_on, original_due_on, due_on) in (0, 3)),
  check (performed_on is null or (performed_on >= requested_on and original_due_on >= performed_on and due_on >= performed_on)),
  check (stage not in ('processing', 'published') or performed_on is not null),
  check (stage <> 'requested' or performed_on is null)
);
create index exams_unit_idx on exams.exams (organization_id, unit_id, stage, due_on);
create index exams_stage_due_idx on exams.exams (organization_id, stage, due_on);
create index exams_professional_idx on exams.exams (organization_id, professional_id, due_on);
create index exams_customer_idx on exams.exams (organization_id, customer_id, requested_on desc);
create index exams_beneficiary_idx on exams.exams (organization_id, beneficiary_id, type_id, requested_on);

-- Cada versão é um conjunto fechado: um laudo e as imagens dele. Substituir cria outra versão.
create table exams.report_versions (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  exam_id uuid not null,
  number integer not null check (number > 0),
  object_key text not null unique,
  checksum bytea not null check (octet_length(checksum) = 32),
  bytes bigint not null check (bytes > 0),
  verified_at timestamptz,
  state text not null default 'staged' check (state in ('staged', 'published', 'withdrawn', 'rejected')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  withdrawn_at timestamptz,
  primary key (organization_id, id),
  unique (organization_id, exam_id, number),
  foreign key (organization_id, exam_id) references exams.exams (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id),
  check (state <> 'published' or (published_at is not null and verified_at is not null and withdrawn_at is null)),
  check (state <> 'withdrawn' or (published_at is not null and withdrawn_at is not null)),
  check (state not in ('staged', 'rejected') or published_at is null)
);
create unique index report_versions_current_idx on exams.report_versions (organization_id, exam_id) where state = 'published';
create table exams.attachments (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  report_version_id uuid not null,
  position integer not null check (position between 1 and 100),
  object_key text not null unique,
  media_type text not null check (media_type in ('image/jpeg', 'image/png', 'image/webp')),
  checksum bytea not null check (octet_length(checksum) = 32),
  bytes bigint not null check (bytes > 0),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  unique (organization_id, report_version_id, position),
  foreign key (organization_id, report_version_id) references exams.report_versions (organization_id, id)
);

-- Mesma regra de dueDate em packages/contracts; um teste compara as duas.
-- Nulo para quem tem exams.view_all; para os demais, a própria pessoa, que só vê os exames dela.
create function exams.limited_staff() returns uuid language sql stable set search_path = '' as $$
  select core.current_staff() where not exists (select 1 from core.membership_permissions p
    where p.organization_id = core.current_organization() and p.user_id = core.current_staff() and p.permission = 'exams.view_all')
$$;
-- O exame é de quem o registrou, de quem o fez e de quem vai enviar o resultado.
create function exams.professionals_of(p_organization uuid, p_user uuid) returns setof uuid language sql stable set search_path = '' as $$
  select p.id from exams.professionals p where p.organization_id = p_organization and p.user_id = p_user
$$;
-- A mesma regra das políticas staff_unit e staff_own, para as funções que rodam como o dono das tabelas.
create function exams.staff_sees(e exams.exams) returns boolean language sql stable set search_path = '' as $$
  -- Exame sem executor dá nulo na comparação; nulo aqui precisa ser recusa.
  select coalesce(e.organization_id = core.current_organization() and e.unit_id in (select core.staff_units())
    and (exams.limited_staff() is null or e.created_by = core.current_staff()
      or e.professional_id in (select exams.professionals_of(e.organization_id, core.current_staff()))
      or e.performer_professional_id in (select exams.professionals_of(e.organization_id, core.current_staff()))), false)
$$;
-- Avisa do exame repetido mesmo quando ele é de um colega; não diz mais nada sobre ele.
create function exams.already_registered(p_pet uuid, p_type uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from exams.exams e where e.organization_id = core.current_organization() and e.beneficiary_id = p_pet
    and e.type_id = p_type and coalesce(e.performed_on, e.requested_on) = p_day and e.stage <> 'cancelled')
$$;

create function exams.compute_due(p_start date, p_days integer, p_business boolean, p_holidays jsonb) returns date
language plpgsql immutable set search_path = '' as $$
declare
  d date := p_start;
  counted integer := 0;
begin
  if d is null or p_business is null or p_days is null or p_days not between 0 and 365
    or jsonb_typeof(p_holidays) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Regra de prazo inválida';
  end if;
  if not p_business then return d + p_days; end if;
  while counted < p_days loop
    d := d + 1;
    if extract(isodow from d) < 6 and not (p_holidays ? to_char(d, 'YYYY-MM-DD')) then counted := counted + 1; end if;
  end loop;
  return d;
end $$;

-- Feriados nacionais por lei. Carnaval e Corpus Christi são ponto facultativo ou locais: a clínica inclui se quiser.
create function exams.national_holidays(p_year integer) returns table (day date, description text)
language plpgsql immutable set search_path = '' as $$
declare
  a integer := p_year % 19; b integer := p_year / 100; c integer := p_year % 100;
  h integer := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l integer := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  n integer := h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
begin
  return query select make_date(p_year, f.m, f.d), f.t from (values
    (1, 1, 'Confraternização Universal'), (4, 21, 'Tiradentes'), (5, 1, 'Dia do Trabalho'), (9, 7, 'Independência do Brasil'),
    (10, 12, 'Nossa Senhora Aparecida'), (11, 2, 'Finados'), (11, 15, 'Proclamação da República'), (11, 20, 'Consciência Negra'), (12, 25, 'Natal')) f (m, d, t)
  union all select make_date(p_year, n / 31, n % 31 + 1) - 2, 'Sexta-feira Santa';
end $$;
-- Dias sem expediente a partir de uma data: nacionais e os da clínica, menos aqueles em que ela trabalha.
create function exams.holidays_from(p_organization uuid, p_from date) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_char(d.day, 'YYYY-MM-DD') order by d.day), '[]') from (
    select n.day from generate_series(extract(year from p_from)::integer, extract(year from p_from)::integer + 2) y, exams.national_holidays(y) n
    where not exists (select 1 from exams.holidays w where w.organization_id = p_organization and w.day = n.day and w.works)
    union select h.day from exams.holidays h where h.organization_id = p_organization and not h.works
  ) d where d.day >= p_from
$$;

create function exams.check_responsible(p_professional uuid, p_laboratory uuid) returns void
language plpgsql stable set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  if num_nonnulls(p_professional, p_laboratory) <> 1
    or (p_professional is not null and not exists (select 1 from exams.professionals where organization_id = org and id = p_professional and active))
    or (p_laboratory is not null and not exists (select 1 from exams.laboratories where organization_id = org and id = p_laboratory and active)) then
    raise exception using errcode = '22023', message = 'Responsável inválido';
  end if;
end $$;

-- Registro com o mínimo: unidade, celular, pet, tipos e responsável. FL002: possível exame repetido, pede confirmação.
create function exams.register_exams(p_key text, p_input jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('exams.register');
  unit uuid; prof uuid; lab uuid; by_prof uuid; by_lab uuid; customer uuid; pet uuid; type_ids uuid[]; chosen uuid;
  pet_name text; performed date; scheduled date; confirmed boolean; repeated boolean;
  fingerprint bytea; saved core.idempotency_keys%rowtype;
  today date; due date; rule_days integer; rule_business boolean; label text; holidays jsonb;
  exam uuid; created jsonb := '[]'; result jsonb;
begin
  if p_key is null or length(p_key) not between 1 and 128 or jsonb_typeof(p_input) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Dados inválidos';
  end if;
  if exists (select 1 from jsonb_object_keys(p_input) k where k not in ('unit_id', 'phone', 'customer_id', 'new_customer', 'customer_name',
    'beneficiary_id', 'beneficiary_name', 'type_ids', 'professional_id', 'laboratory_id', 'performed_on',
    'scheduled_on', 'performer_professional_id', 'performer_laboratory_id', 'confirm_repeated')) then
    raise exception using errcode = '22023', message = 'Campo inesperado';
  end if;
  fingerprint := sha256(convert_to(p_input::text, 'UTF8'));
  insert into core.idempotency_keys (organization_id, user_id, key, request_hash)
  values (org, staff, p_key, fingerprint) on conflict do nothing;
  select * into saved from core.idempotency_keys where organization_id = org and user_id = staff and key = p_key for update;
  if saved.request_hash <> fingerprint then
    raise exception using errcode = 'FL004', message = 'Operação repetida com dados diferentes';
  end if;
  if saved.response is not null then return saved.response; end if;

  pet_name := nullif(trim(p_input->>'beneficiary_name'), '');
  pet := (p_input->>'beneficiary_id')::uuid;
  unit := (p_input->>'unit_id')::uuid;
  prof := (p_input->>'professional_id')::uuid;
  lab := (p_input->>'laboratory_id')::uuid;
  confirmed := coalesce((p_input->>'confirm_repeated')::boolean, false);
  if jsonb_typeof(p_input->'type_ids') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Escolha o tipo de exame';
  end if;
  select array_agg(distinct value::uuid) into type_ids from jsonb_array_elements_text(p_input->'type_ids');
  if coalesce(cardinality(type_ids), 0) not between 1 and 20 or cardinality(type_ids) <> jsonb_array_length(p_input->'type_ids') then
    raise exception using errcode = '22023', message = 'Escolha o tipo de exame';
  end if;
  if num_nonnulls(pet, pet_name) <> 1 then
    raise exception using errcode = '22023', message = 'Informe o pet';
  end if;
  if unit is null then raise exception using errcode = '22023', message = 'Escolha a unidade'; end if;
  if not exists (select 1 from core.units u where u.organization_id = org and u.id = unit and u.active and u.id in (select core.staff_units())) then
    raise exception using errcode = '42501', message = 'Unidade indisponível';
  end if;
  perform exams.check_responsible(prof, lab);

  customer := core.resolve_customer(unit, p_input->>'phone', p_input->>'customer_name', (p_input->>'customer_id')::uuid, (p_input->>'new_customer')::boolean);
  if pet is not null then
    perform 1 from core.beneficiaries where organization_id = org and id = pet and customer_id = customer;
    if not found then raise exception using errcode = '42501', message = 'Pet indisponível'; end if;
  else
    select id into pet from core.beneficiaries where organization_id = org and customer_id = customer
      and core.name_key(name) = core.name_key(pet_name) order by created_at limit 1;
    if pet is null then
      insert into core.beneficiaries (organization_id, customer_id, name) values (org, customer, pet_name) returning id into pet;
      perform core.audit('beneficiary', pet, 'registered');
    end if;
  end if;

  select (now() at time zone o.timezone)::date into today from core.organizations o where o.id = org;
  -- Sem a data, o exame foi feito hoje; com a data nula, ainda não foi feito.
  performed := case when p_input ? 'performed_on' then (p_input->>'performed_on')::date else today end;
  if performed > today or performed < today - 365 then
    raise exception using errcode = '22023', message = 'A data do exame precisa ser de hoje ou do último ano';
  end if;
  scheduled := (p_input->>'scheduled_on')::date;
  if scheduled is not null and (performed is not null or scheduled < today or scheduled > today + 365) then
    raise exception using errcode = '22023', message = 'A data marcada precisa ser de hoje em diante, em até um ano';
  end if;
  -- Quem fez é o responsável, a menos que seja informada outra pessoa.
  if performed is not null then
    by_prof := (p_input->>'performer_professional_id')::uuid;
    by_lab := (p_input->>'performer_laboratory_id')::uuid;
    if num_nonnulls(by_prof, by_lab) = 0 then
      by_prof := prof;
      by_lab := lab;
    else
      perform exams.check_responsible(by_prof, by_lab);
    end if;
  end if;
  holidays := exams.holidays_from(org, coalesce(performed, today));
  foreach chosen in array type_ids loop
    select t.name, coalesce(r.days, t.days), coalesce(r.business_days, t.business_days) into label, rule_days, rule_business
    from exams.exam_types t left join exams.exam_rules r on r.organization_id = t.organization_id and r.type_id = t.id
      and r.professional_id is not distinct from prof and r.laboratory_id is not distinct from lab
    where t.organization_id = org and t.id = chosen and t.active;
    if not found then raise exception using errcode = '22023', message = 'Tipo de exame indisponível'; end if;
    repeated := exams.already_registered(pet, chosen, coalesce(performed, today));
    if repeated and not confirmed then
      raise exception using errcode = 'FL002', message = 'Este pet já tem este exame registrado nesta data';
    end if;
    due := case when performed is not null then exams.compute_due(performed, rule_days, rule_business, holidays) end;
    insert into exams.exams (organization_id, unit_id, customer_id, beneficiary_id, type_id, professional_id, laboratory_id,
      performer_professional_id, performer_laboratory_id, created_by,
      requested_on, scheduled_on, performed_on, original_due_on, due_on, rule_snapshot, stage)
    values (org, unit, customer, pet, chosen, prof, lab, by_prof, by_lab, staff, least(performed, today), scheduled, performed, due, due,
      jsonb_build_object('type_name', label, 'days', rule_days, 'business_days', rule_business, 'holidays', holidays),
      case when performed is not null then 'processing' else 'requested' end) returning id into exam;
    perform core.audit('exam', exam, 'registered', case when repeated then 'Repetição confirmada' end);
    created := created || jsonb_build_object('id', exam, 'due_on', due, 'version', 1);
  end loop;
  result := jsonb_build_object('customer_id', customer, 'beneficiary_id', pet, 'exams', created);
  update core.idempotency_keys set response = result where organization_id = org and user_id = staff and key = p_key;
  return result;
end $$;

-- Trava o exame e confere se ninguém o alterou enquanto a tela estava aberta.
create function exams.lock_exam(p_exam uuid, p_expected bigint) returns exams.exams
language plpgsql set search_path = '' as $$
declare e exams.exams%rowtype;
begin
  select * into e from exams.exams where organization_id = core.current_organization() and id = p_exam for update;
  if not found or not exams.staff_sees(e) then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
  if e.version is distinct from p_expected then
    raise exception using errcode = 'FL003', message = 'Exame alterado por outra pessoa';
  end if;
  return e;
end $$;

-- Roda como o dono das tabelas porque quem passa um exame adiante pode deixar de vê-lo; lock_exam confere o acesso antes.
create function exams.change_exam(p_exam uuid, p_expected bigint, p_command jsonb) returns bigint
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
  if e.stage in ('published', 'cancelled') then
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
    when 'cancel' then e.stage := 'cancelled';
    else raise exception using errcode = '22023', message = 'Operação inválida';
  end case;
  update exams.exams set beneficiary_id = e.beneficiary_id, type_id = e.type_id, rule_snapshot = e.rule_snapshot,
    requested_on = e.requested_on, scheduled_on = e.scheduled_on, performed_on = e.performed_on, original_due_on = e.original_due_on, due_on = e.due_on, stage = e.stage,
    professional_id = e.professional_id, laboratory_id = e.laboratory_id,
    performer_professional_id = e.performer_professional_id, performer_laboratory_id = e.performer_laboratory_id, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  -- O que mudou fica registrado com o valor anterior.
  perform core.audit('exam', e.id, kind, why, jsonb_build_object('stage', e.stage, 'due_on', e.due_on)
    || case when kind in ('correct', 'assign', 'reschedule', 'schedule') then jsonb_build_object('before', jsonb_build_object('pet', old_pet, 'beneficiary_id', before.beneficiary_id,
      'type_id', before.type_id, 'performed_on', before.performed_on, 'scheduled_on', before.scheduled_on, 'due_on', before.due_on,
      'professional_id', before.professional_id, 'laboratory_id', before.laboratory_id)) else '{}' end);
  return e.version + 1;
end $$;

-- Publica um laudo já verificado. Se havia outro no ar, ele sai na mesma transação.
create function exams.publish_report(p_exam uuid, p_expected bigint, p_report uuid, p_reason text default null) returns bigint
language plpgsql set search_path = '' as $$
declare
  e exams.exams%rowtype;
  why text := nullif(trim(p_reason), '');
begin
  perform core.require_permission('exams.publish');
  e := exams.lock_exam(p_exam, p_expected);
  if e.stage not in ('processing', 'published') then
    raise exception using errcode = '22023', message = 'O exame ainda não pode ser publicado';
  end if;
  if e.stage = 'published' and why is null then
    raise exception using errcode = '22023', message = 'Informe o motivo da substituição';
  end if;
  perform 1 from exams.report_versions where organization_id = e.organization_id and id = p_report and exam_id = e.id
    and state = 'staged' and verified_at is not null for update;
  if not found or exists (select 1 from exams.attachments where organization_id = e.organization_id
    and report_version_id = p_report and verified_at is null) then
    raise exception using errcode = '22023', message = 'O laudo ou uma imagem ainda não foi verificado';
  end if;
  update exams.report_versions set state = 'withdrawn', withdrawn_at = now()
  where organization_id = e.organization_id and exam_id = e.id and state = 'published';
  update exams.report_versions set state = 'published', published_at = now()
  where organization_id = e.organization_id and id = p_report;
  update exams.exams set stage = 'published', notified_at = null, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  perform core.audit('exam', e.id, case when e.stage = 'published' then 'report_replaced' else 'published' end, why,
    jsonb_build_object('report_version_id', p_report));
  return e.version + 1;
end $$;

create function exams.withdraw_report(p_exam uuid, p_expected bigint, p_reason text) returns bigint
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
  update exams.exams set stage = 'processing', notified_at = null, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  perform core.audit('exam', e.id, 'report_withdrawn', trim(p_reason));
  return e.version + 1;
end $$;

-- Primeira vez que o tutor abriu, depois da publicação, uma página que mostra este exame.
create function exams.seen_at(e exams.exams, p_published timestamptz) returns timestamptz language sql stable set search_path = '' as $$
  select min(v.created_at) from core.access_links k join core.access_events v on v.organization_id = k.organization_id and v.link_id = k.id
  where e.stage = 'published' and k.organization_id = e.organization_id and k.customer_id = e.customer_id and v.event = 'viewed' and v.created_at >= p_published
    and (k.only_staff is null or k.only_staff = e.created_by
      or e.professional_id in (select exams.professionals_of(e.organization_id, k.only_staff))
      or e.performer_professional_id in (select exams.professionals_of(e.organization_id, k.only_staff)))
$$;

-- O link mostra tudo o que está pronto para o tutor, então um aviso vale para todos os resultados dele que a pessoa vê.
create function exams.mark_notified(p_exam uuid) returns integer language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  customer uuid;
  total integer;
begin
  perform core.require_permission('core.links');
  select e.customer_id into customer from exams.exams e where e.organization_id = org and e.id = p_exam;
  if not found then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
  update exams.exams e set notified_at = now()
  where e.organization_id = org and e.customer_id = customer and e.stage = 'published' and e.notified_at is null;
  get diagnostics total = row_count;
  perform core.audit('customer', customer, 'notified', null, jsonb_build_object('exam_id', p_exam, 'total', total));
  return total;
end $$;

-- O que o tutor vê: só os próprios exames, e arquivos somente depois de publicados.
create function exams.portal_exams(p_session_hash bytea) returns jsonb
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

-- Laudo ou imagem para o tutor: só do que está publicado e é dele.
create function exams.portal_file(p_session_hash bytea, p_file uuid) returns table (object_key text, media_type text)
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
  select p.object_key, 'application/pdf' from published p where p.id = p_file
  union all
  select a.object_key, a.media_type from published p
  join exams.attachments a on a.organization_id = p.organization_id and a.report_version_id = p.id where a.id = p_file
$$;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'exams' loop
    execute format('alter table exams.%I enable row level security', t.tablename);
    execute format('alter table exams.%I force row level security', t.tablename);
    execute format('create policy staff_organization on exams.%I to fluy_api using (organization_id = (select core.current_organization())) with check (organization_id = (select core.current_organization()))', t.tablename);
  end loop;
end $$;

-- Além da empresa, a unidade: quem não está nela não vê o exame, o laudo nem as imagens.
create policy staff_unit on exams.exams as restrictive to fluy_api
  using (unit_id in (select core.staff_units())) with check (unit_id in (select core.staff_units()));
-- E a pessoa: sem exams.view_all, só os próprios exames. O laudo e as imagens seguem o exame.
create policy staff_own on exams.exams as restrictive to fluy_api
  using ((select exams.limited_staff()) is null or created_by = (select core.current_staff())
    or professional_id in (select exams.professionals_of(core.current_organization(), core.current_staff()))
    or performer_professional_id in (select exams.professionals_of(core.current_organization(), core.current_staff())))
  with check (true);
create policy staff_unit on exams.report_versions as restrictive to fluy_api
  using (exam_id in (select e.id from exams.exams e)) with check (exam_id in (select e.id from exams.exams e));
create policy staff_unit on exams.attachments as restrictive to fluy_api
  using (report_version_id in (select r.id from exams.report_versions r)) with check (report_version_id in (select r.id from exams.report_versions r));

revoke all on all tables in schema exams from public;
revoke all on all functions in schema exams from public;
grant usage on schema exams to fluy_api;
grant select on all tables in schema exams to fluy_api;
grant insert on exams.exams to fluy_api;
-- As demais colunas só mudam por exams.change_exam.
grant update (stage, notified_at, version, updated_at) on exams.exams to fluy_api;
grant update (state, published_at, withdrawn_at) on exams.report_versions to fluy_api;
grant execute on all functions in schema exams to fluy_api;
