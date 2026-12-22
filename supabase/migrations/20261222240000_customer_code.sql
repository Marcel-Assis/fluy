-- Entrada do cliente pelo site, com o WhatsApp e um código fixo de 6 números, por decisão do fundador em 22/12/2026.
-- O link continua valendo. O código fica legível porque vai em toda mensagem; a defesa é o limite de tentativas, não o segredo do banco.
create table core.customer_codes (
  organization_id uuid not null,
  customer_id uuid not null,
  code text not null check (code ~ '^[0-9]{6}$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, customer_id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id)
);
-- Erros por celular, existindo ou não cadastro. Guarda o hash para não juntar números de quem não é cliente.
create table core.code_attempts (
  phone_hash bytea not null check (octet_length(phone_hash) = 32),
  tried_at timestamptz not null default now()
);
create index code_attempts_idx on core.code_attempts (phone_hash, tried_at);
create index code_attempts_age_idx on core.code_attempts (tried_at);
create index customers_phone_code_idx on core.customers (phone);

-- Sem política: só as funções abaixo leem estas tabelas.
alter table core.customer_codes enable row level security;
alter table core.customer_codes force row level security;
alter table core.code_attempts enable row level security;
alter table core.code_attempts force row level security;
revoke all on core.customer_codes, core.code_attempts from public;

create function core.lock_phone(p_phone text) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('fluy.phone:' || p_phone, 0))
$$;

-- Devolve o código do cliente e cria na primeira vez. Com p_renew, cancela também os links e as sessões.
-- Quem não vê todos os exames não pode receber o código: ele abre tudo o que é do cliente. O módulo confere isso antes.
create function core.customer_code(p_customer uuid, p_renew boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.links');
  number text;
  result text;
begin
  select phone into number from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  if p_renew then
    perform core.revoke_access_links(p_customer);
    delete from core.customer_codes where organization_id = org and customer_id = p_customer;
  end if;
  select code into result from core.customer_codes where organization_id = org and customer_id = p_customer;
  if found then return result; end if;
  perform core.lock_phone(number);
  -- O mesmo celular pode ter cadastro em mais de uma empresa: é o código que diz em qual a pessoa entra.
  loop
    -- Os 8 primeiros dígitos do UUID v4 são aleatórios, de fonte segura.
    result := lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from core.customer_codes x join core.customers c on c.organization_id = x.organization_id and c.id = x.customer_id
      where c.phone = number and x.code = result);
  end loop;
  insert into core.customer_codes (organization_id, customer_id, code, created_by) values (org, p_customer, result, staff);
  perform core.audit('customer', p_customer, case when p_renew then 'code_renewed' else 'code_created' end);
  return result;
end $$;

-- Número corrigido: o código pode ter ido para outra pessoa, então o próximo aviso leva um novo.
create function core.forget_code_on_phone_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from core.customer_codes where organization_id = new.organization_id and customer_id = new.id;
  return new;
end $$;
create trigger customers_phone_changed_code after update of phone on core.customers
for each row when (old.phone is distinct from new.phone) execute function core.forget_code_on_phone_change();

-- Entrada pelo site. Nulo quando não confere; {"blocked": true} depois de 5 erros em 15 minutos ou 20 em um dia no mesmo celular.
-- A sessão nasce de um link interno, que ninguém recebe: assim as regras de validade e cancelamento são as mesmas.
create function core.enter_with_code(p_phone text, p_code text, p_new_session bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hashed bytea := sha256(convert_to(p_phone, 'UTF8'));
  owner record;
  link uuid;
begin
  if p_phone is null or p_code is null then return null; end if;
  perform core.lock_phone(p_phone);
  delete from core.code_attempts where tried_at < now() - interval '1 day';
  if (select count(*) filter (where tried_at > now() - interval '15 minutes') >= 5 or count(*) >= 20 from core.code_attempts where phone_hash = hashed) then
    return jsonb_build_object('blocked', true);
  end if;
  select x.organization_id, x.customer_id, x.created_by, o.name, o.brand_color into owner
  from core.customers c
  join core.customer_codes x on x.organization_id = c.organization_id and x.customer_id = c.id
  join core.organizations o on o.id = c.organization_id
  where c.phone = p_phone and x.code = p_code and o.active;
  if not found then
    insert into core.code_attempts (phone_hash) values (hashed);
    return null;
  end if;
  delete from core.code_attempts where phone_hash = hashed;
  insert into core.access_links (organization_id, customer_id, token_hash, created_by, expires_at)
  values (owner.organization_id, owner.customer_id, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), owner.created_by, now() + interval '30 days')
  returning id into link;
  insert into core.access_sessions (organization_id, link_id, token_hash, expires_at) values (owner.organization_id, link, p_new_session, now() + interval '30 days');
  insert into core.access_events (organization_id, link_id, event) values (owner.organization_id, link, 'opened');
  return jsonb_build_object('organization', owner.name, 'brand_color', owner.brand_color);
end $$;

-- Sair em um aparelho emprestado.
create function core.close_customer_session(p_session_hash bytea) returns void language sql security definer set search_path = '' as $$
  update core.access_sessions set expires_at = now() where token_hash = p_session_hash and expires_at > now()
$$;

revoke all on function core.lock_phone(text), core.customer_code(uuid, boolean), core.forget_code_on_phone_change(),
  core.enter_with_code(text, text, bytea), core.close_customer_session(bytea) from public;
grant execute on function core.customer_code(uuid, boolean), core.enter_with_code(text, text, bytea), core.close_customer_session(bytea) to fluy_api;
