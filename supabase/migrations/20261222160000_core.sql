-- Núcleo do Fluy: empresas, equipe, clientes, links de acesso e auditoria.
-- O navegador não acessa nada aqui. Só a API entra, com o papel fluy_api, que não ignora RLS.
-- As funções SECURITY DEFINER exigem que o dono das tabelas tenha BYPASSRLS (é o caso do postgres no Supabase).
create schema core;
revoke all on schema core from public;
alter default privileges in schema core revoke execute on functions from public;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'fluy_api') then
    create role fluy_api nologin noinherit nobypassrls;
  end if;
end $$;

create table core.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  timezone text not null default 'America/Sao_Paulo',
  -- Cor da empresa nas telas dela; nula usa a do Fluy.
  brand_color text check (brand_color ~ '^#[0-9a-f]{6}$'),
  -- Falso: cada unidade só encontra os clientes que ela mesma atendeu. Pode mudar a qualquer momento, sem perda.
  share_customers boolean not null default true,
  -- Texto que a própria empresa aprovou; nulo não mostra nada ao cliente.
  privacy_notice text check (length(trim(privacy_notice)) between 1 and 6000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table core.organization_modules (
  organization_id uuid not null references core.organizations(id),
  module text not null check (module ~ '^[a-z]+$' and module <> 'core'),
  enabled_at timestamptz not null default now(),
  primary key (organization_id, module)
);
-- Unidades da mesma empresa compartilham clientes e pets, a menos que ela desligue share_customers. Empresas diferentes não compartilham nada.
create table core.units (
  organization_id uuid not null references core.organizations(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  -- WhatsApp que o cliente usa para falar com a unidade. Pode ser fixo.
  contact_phone text check (contact_phone ~ '^[1-9]{2}[0-9]{8,9}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (organization_id, id)
);
create table core.memberships (
  organization_id uuid not null references core.organizations(id),
  user_id uuid not null references auth.users(id),
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  active boolean not null default true,
  -- Verdadeiro para quem acompanha a empresa inteira, inclusive unidades criadas depois.
  all_units boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index memberships_user_idx on core.memberships (user_id);
create table core.membership_permissions (
  organization_id uuid not null,
  user_id uuid not null,
  permission text not null check (permission ~ '^[a-z]+\.[a-z_]+$'),
  primary key (organization_id, user_id, permission),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id) on delete cascade
);

-- As permissões da pessoa valem somente nas unidades em que ela está.
create table core.membership_units (
  organization_id uuid not null,
  user_id uuid not null,
  unit_id uuid not null,
  primary key (organization_id, user_id, unit_id),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id) on delete cascade,
  foreign key (organization_id, unit_id) references core.units (organization_id, id)
);
create index membership_units_unit_idx on core.membership_units (organization_id, unit_id);

-- O mesmo celular pode pertencer a mais de um cliente (D020), por isso não é único.
create table core.customers (
  organization_id uuid not null references core.organizations(id),
  id uuid not null default gen_random_uuid(),
  phone text not null check (phone ~ '^[1-9]{2}9[0-9]{8}$'),
  name text check (length(trim(name)) between 1 and 120),
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, id)
);
create index customers_phone_idx on core.customers (organization_id, phone);
-- Unidades que já atenderam o cliente. Registrado sempre, para valer se o compartilhamento for desligado.
create table core.customer_units (
  organization_id uuid not null,
  customer_id uuid not null,
  unit_id uuid not null,
  primary key (organization_id, customer_id, unit_id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id),
  foreign key (organization_id, unit_id) references core.units (organization_id, id)
);
create index customer_units_unit_idx on core.customer_units (organization_id, unit_id);
create table core.beneficiaries (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  species text check (length(species) <= 50),
  breed text check (length(breed) <= 80),
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  unique (organization_id, id, customer_id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id)
);
create index beneficiaries_customer_idx on core.beneficiaries (organization_id, customer_id);

-- Só o hash do código fica guardado. O link não é consumido ao abrir, por causa da prévia do WhatsApp.
create table core.access_links (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_by uuid not null,
  -- Preenchido quando quem enviou não vê tudo: o link mostra só o que é dessa pessoa, para não virar um atalho.
  only_staff uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  primary key (organization_id, id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id),
  check (only_staff = created_by),
  check (expires_at > created_at)
);
create index access_links_customer_idx on core.access_links (organization_id, customer_id);
create table core.access_sessions (
  organization_id uuid not null,
  link_id uuid not null,
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (organization_id, link_id) references core.access_links (organization_id, id)
);
create index access_sessions_link_idx on core.access_sessions (organization_id, link_id);
create table core.access_events (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  link_id uuid not null,
  event text not null check (event in ('opened', 'viewed')),
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, link_id) references core.access_links (organization_id, id)
);
create index access_events_link_idx on core.access_events (organization_id, link_id, created_at desc);

create table core.audit_events (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  reason text check (length(reason) <= 240),
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id)
);
create index audit_events_entity_idx on core.audit_events (organization_id, entity_type, entity_id, created_at desc);
create table core.idempotency_keys (
  organization_id uuid not null,
  user_id uuid not null,
  key text not null check (length(key) between 1 and 128),
  request_hash bytea not null check (octet_length(request_hash) = 32),
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id, key),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id)
);

-- Contexto da equipe, válido só na transação. A API confere o login antes de informar o usuário.
create function core.current_organization() returns uuid language sql stable set search_path = '' as
$$ select nullif(current_setting('fluy.organization_id', true), '')::uuid $$;
create function core.current_staff() returns uuid language sql stable set search_path = '' as
$$ select nullif(current_setting('fluy.user_id', true), '')::uuid $$;

create function core.set_staff_context(p_organization uuid, p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform set_config('fluy.organization_id', coalesce(p_organization::text, ''), true);
  perform set_config('fluy.user_id', coalesce(p_user::text, ''), true);
  if not exists (
    select 1 from core.memberships m join core.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization and m.user_id = p_user and m.active and o.active
  ) then
    perform set_config('fluy.organization_id', '', true);
    perform set_config('fluy.user_id', '', true);
    raise exception using errcode = '42501', message = 'Acesso negado';
  end if;
end $$;

-- Confere equipe ativa, permissão e módulo ligado (o módulo é o prefixo da permissão).
create function core.require_permission(p_permission text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.current_staff();
  module_name text := split_part(p_permission, '.', 1);
begin
  if not exists (
    select 1 from core.membership_permissions p
    join core.memberships m on m.organization_id = p.organization_id and m.user_id = p.user_id
    join core.organizations o on o.id = m.organization_id
    where p.organization_id = org and p.user_id = staff and p.permission = p_permission and m.active and o.active
  ) or (module_name <> 'core' and not exists (
    select 1 from core.organization_modules x where x.organization_id = org and x.module = module_name
  )) then
    raise exception using errcode = '42501', message = 'Acesso negado';
  end if;
  return staff;
end $$;

-- Unidades que a pessoa atual enxerga. As desativadas continuam aqui, para o histórico não sumir.
create function core.staff_units() returns setof uuid language sql stable set search_path = '' as $$
  select u.id from core.units u
  join core.memberships m on m.organization_id = u.organization_id and m.user_id = core.current_staff() and m.active
  where u.organization_id = core.current_organization() and (m.all_units or exists (
    select 1 from core.membership_units x where x.organization_id = u.organization_id and x.user_id = m.user_id and x.unit_id = u.id))
$$;

create function core.shares_customers() returns boolean language sql stable set search_path = '' as
$$ select share_customers from core.organizations where id = core.current_organization() $$;
-- Clientes que podem ser encontrados ao registrar algo nesta unidade.
create function core.customers_in_unit(p_unit uuid) returns setof uuid language sql stable set search_path = '' as $$
  select c.id from core.customers c where c.organization_id = core.current_organization() and (core.shares_customers() or exists (
    select 1 from core.customer_units x where x.organization_id = c.organization_id and x.customer_id = c.id and x.unit_id = p_unit))
$$;

create function core.audit(p_type text, p_id uuid, p_action text, p_reason text default null, p_metadata jsonb default '{}')
returns void language sql set search_path = '' as $$
  insert into core.audit_events (organization_id, user_id, entity_type, entity_id, action, reason, metadata)
  values (core.current_organization(), core.current_staff(), p_type, p_id, p_action, p_reason, p_metadata)
$$;

-- Compara nomes sem diferença de acento, maiúscula ou espaço.
create function core.name_key(p_name text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(translate(trim(p_name), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')), '\s+', ' ', 'g')
$$;

-- Encontra ou cria o cliente pelo celular. FL001: a pessoa precisa escolher entre cadastros.
create function core.resolve_customer(p_unit uuid, p_phone text, p_name text, p_customer uuid, p_new boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  clean_name text := nullif(trim(p_name), '');
  found_ids uuid[];
  result uuid;
  current_name text;
begin
  if p_phone is null or p_phone !~ '^[1-9]{2}9[0-9]{8}$' then
    raise exception using errcode = '22023', message = 'Celular inválido';
  end if;
  -- Duas pessoas registrando o mesmo celular ao mesmo tempo não criam dois cadastros.
  perform pg_advisory_xact_lock(hashtextextended(org::text || p_phone, 0));
  if p_customer is not null then
    select id into result from core.customers where organization_id = org and id = p_customer and phone = p_phone
      and id in (select core.customers_in_unit(p_unit));
    if result is null then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  elsif not coalesce(p_new, false) then
    select array_agg(id) into found_ids from core.customers where organization_id = org and phone = p_phone
      and id in (select core.customers_in_unit(p_unit));
    if cardinality(found_ids) > 1 then
      raise exception using errcode = 'FL001', message = 'Há mais de um cadastro com este celular';
    end if;
    result := found_ids[1];
    if result is not null then
      select name into current_name from core.customers where organization_id = org and id = result;
      if core.name_key(current_name) <> core.name_key(clean_name) then
        raise exception using errcode = 'FL001', message = 'Este celular já está em outro nome';
      end if;
    end if;
  end if;
  if result is null then
    -- Sem RETURNING: com cadastro separado, o cliente só fica visível depois de ligado à unidade.
    result := gen_random_uuid();
    insert into core.customers (organization_id, id, phone, name) values (org, result, p_phone, clean_name);
    perform core.audit('customer', result, 'registered');
  elsif clean_name is not null then
    update core.customers set name = clean_name, version = version + 1, updated_at = now()
    where organization_id = org and id = result and name is null;
  end if;
  insert into core.customer_units (organization_id, customer_id, unit_id) values (org, result, p_unit) on conflict do nothing;
  return result;
end $$;

create function core.change_customer_phone(p_customer uuid, p_expected bigint, p_phone text) returns bigint
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  current_version bigint;
begin
  perform core.require_permission('core.customers');
  if p_phone is null or p_phone !~ '^[1-9]{2}9[0-9]{8}$' then
    raise exception using errcode = '22023', message = 'Celular inválido';
  end if;
  select version into current_version from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  if current_version is distinct from p_expected then
    raise exception using errcode = 'FL003', message = 'Cadastro alterado por outra pessoa';
  end if;
  update core.customers set phone = p_phone, version = version + 1, updated_at = now()
  where organization_id = org and id = p_customer;
  perform core.audit('customer', p_customer, 'phone_changed');
  return current_version + 1;
end $$;

-- Celular trocado cancela os links antigos, seja qual for o caminho da alteração.
create function core.revoke_links_on_phone_change() returns trigger language plpgsql set search_path = '' as $$
begin
  update core.access_links set revoked_at = now()
  where organization_id = new.organization_id and customer_id = new.id and revoked_at is null;
  return new;
end $$;
create trigger customers_phone_changed after update of phone on core.customers
for each row when (old.phone is distinct from new.phone) execute function core.revoke_links_on_phone_change();

create function core.issue_access_link(p_customer uuid, p_token_hash bytea, p_days integer, p_only_staff uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.links');
  result uuid;
begin
  if p_days is null or p_days not between 1 and 365 then
    raise exception using errcode = '22023', message = 'Validade inválida';
  end if;
  -- Trava o cliente para não emitir um link durante a troca do celular.
  perform 1 from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  insert into core.access_links (organization_id, customer_id, token_hash, created_by, only_staff, expires_at)
  values (org, p_customer, p_token_hash, staff, p_only_staff, now() + make_interval(days => p_days)) returning id into result;
  perform core.audit('customer', p_customer, 'link_issued', null, jsonb_build_object('link_id', result));
  return result;
end $$;

create function core.revoke_access_links(p_customer uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  total integer;
begin
  perform core.require_permission('core.links');
  perform 1 from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  update core.access_links set revoked_at = now()
  where organization_id = org and customer_id = p_customer and revoked_at is null;
  get diagnostics total = row_count;
  perform core.audit('customer', p_customer, 'links_revoked', null, jsonb_build_object('total', total));
  return total;
end $$;

-- Lado do cliente. Não há contexto de equipe: estas funções são a única porta e nunca recebem a empresa de fora.
-- Uso interno dos módulos. A API não pode chamar direto.
create function core.session_customer(p_session_hash bytea)
returns table (organization_id uuid, customer_id uuid, link_id uuid, only_staff uuid)
language sql stable security definer set search_path = '' as $$
  select l.organization_id, l.customer_id, l.id, l.only_staff
  from core.access_sessions s
  join core.access_links l on l.organization_id = s.organization_id and l.id = s.link_id
  join core.organizations o on o.id = l.organization_id
  where s.token_hash = p_session_hash and s.expires_at > now()
    and l.revoked_at is null and l.expires_at > now() and o.active
$$;

-- O link basta para entrar, por decisão do fundador. Abrir de novo no mesmo aparelho aproveita a sessão que ainda vale,
-- a menos que o link novo mostre mais do que ela.
-- Nulo se o link não existe, venceu ou foi cancelado.
create function core.open_access_link(p_token_hash bytea, p_current_session bytea, p_new_session bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link record;
  reused boolean;
begin
  select l.organization_id, l.id, l.customer_id, l.only_staff, l.expires_at, o.name, o.brand_color into link
  from core.access_links l join core.organizations o on o.id = l.organization_id
  where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now() and o.active;
  if not found then return null; end if;
  reused := exists (select 1 from core.session_customer(p_current_session) s
    where s.organization_id = link.organization_id and s.customer_id = link.customer_id
      and (s.only_staff is null or s.only_staff = link.only_staff));
  if not reused then
    insert into core.access_sessions (organization_id, link_id, token_hash, expires_at)
    values (link.organization_id, link.id, p_new_session, least(link.expires_at, now() + interval '30 days'));
    insert into core.access_events (organization_id, link_id, event) values (link.organization_id, link.id, 'opened');
  end if;
  return jsonb_build_object('organization', link.name, 'brand_color', link.brand_color, 'reused', reused);
end $$;

-- Quem atende o cliente de um link que não abre mais, para ele poder pedir outro. Nulo se o código nunca existiu.
create function core.link_contacts(p_token_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('organization', o.name, 'brand_color', o.brand_color, 'contacts', (
    select coalesce(jsonb_agg(jsonb_build_object('unit', u.name, 'phone', u.contact_phone) order by u.name), '[]')
    from core.customer_units x join core.units u on u.organization_id = x.organization_id and u.id = x.unit_id
    where x.organization_id = l.organization_id and x.customer_id = l.customer_id and u.active and u.contact_phone is not null))
  from core.access_links l join core.organizations o on o.id = l.organization_id
  where l.token_hash = p_token_hash and o.active
$$;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'core' loop
    execute format('alter table core.%I enable row level security', t.tablename);
    execute format('alter table core.%I force row level security', t.tablename);
    execute format('create policy staff_organization on core.%I to fluy_api using (%s = (select core.current_organization())) with check (%s = (select core.current_organization()))',
      t.tablename, case t.tablename when 'organizations' then 'id' else 'organization_id' end,
      case t.tablename when 'organizations' then 'id' else 'organization_id' end);
  end loop;
end $$;

-- Cadastro separado por unidade, quando a empresa escolhe assim. Vale para clientes e pets.
create policy staff_unit on core.customer_units as restrictive to fluy_api
  using (unit_id in (select core.staff_units())) with check (unit_id in (select core.staff_units()));
create policy staff_unit_select on core.customers as restrictive for select to fluy_api
  using ((select core.shares_customers()) or id in (select x.customer_id from core.customer_units x));
create policy staff_unit on core.beneficiaries as restrictive to fluy_api
  using (customer_id in (select c.id from core.customers c)) with check (customer_id in (select c.id from core.customers c));

revoke all on all tables in schema core from public;
revoke all on all functions in schema core from public;
grant usage on schema core to fluy_api;
grant select on core.organizations, core.organization_modules, core.units, core.memberships, core.membership_units, core.membership_permissions,
  core.customers, core.customer_units, core.beneficiaries, core.access_events, core.audit_events, core.idempotency_keys to fluy_api;
grant select (organization_id, id, customer_id, created_by, only_staff, created_at, expires_at, revoked_at)
  on core.access_links to fluy_api;
grant insert on core.customers, core.customer_units, core.beneficiaries, core.access_links, core.audit_events, core.idempotency_keys to fluy_api;
grant update (phone, name, version, updated_at) on core.customers to fluy_api;
grant update (revoked_at) on core.access_links to fluy_api;
grant update (response) on core.idempotency_keys to fluy_api;
grant execute on function core.current_organization(), core.current_staff(), core.set_staff_context(uuid, uuid),
  core.require_permission(text), core.staff_units(), core.shares_customers(), core.customers_in_unit(uuid), core.audit(text, uuid, text, text, jsonb), core.name_key(text),
  core.resolve_customer(uuid, text, text, uuid, boolean), core.change_customer_phone(uuid, bigint, text),
  core.revoke_links_on_phone_change(), core.issue_access_link(uuid, bytea, integer, uuid), core.revoke_access_links(uuid),
  core.open_access_link(bytea, bytea, bytea), core.link_contacts(bytea) to fluy_api;
