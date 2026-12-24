-- Senha criada pelo próprio cliente, por decisão do fundador em 24/12/2026: o CPF vale só no primeiro acesso, e a equipe não gera nem envia nada.
-- Quem cadastra conhece o WhatsApp e o CPF. Depois que o cliente cria a senha, esses dois dados não bastam mais.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table core.customer_passwords (
  organization_id uuid not null,
  customer_id uuid not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, customer_id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id)
);
-- Sem política: só as funções abaixo leem esta tabela.
alter table core.customer_passwords enable row level security;
alter table core.customer_passwords force row level security;
revoke all on core.customer_passwords from public;

create function core.has_customer_password(p_customer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.customer_passwords where organization_id = core.current_organization() and customer_id = p_customer)
$$;

-- Para quem esqueceu: o próximo acesso volta a ser com o CPF. Encerra também quem já estava dentro, que pode não ser o cliente.
-- A API confere antes se a pessoa da equipe vê este cliente.
create function core.reset_customer_password(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.customers');
  perform 1 from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  delete from core.customer_passwords where organization_id = org and customer_id = p_customer;
  if not found then return; end if;
  update core.access_links set revoked_at = now() where organization_id = org and customer_id = p_customer and revoked_at is null;
  perform core.audit('customer', p_customer, 'password_reset');
end $$;

-- CPF corrigido: a senha pode ser de outra pessoa.
create function core.forget_password_on_document_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from core.customer_passwords where organization_id = new.organization_id and customer_id = new.customer_id;
  return new;
end $$;
create trigger customer_document_changed_password after update of document on core.customer_documents
for each row when (old.document is distinct from new.document) execute function core.forget_password_on_document_change();

-- Uma entrada só. Com o CPF: {"create_password"} se falta criar a senha, {"has_password"} se ela já existe; com p_new_password, cria e entra.
-- Com p_secret: a senha do cliente ou o código fixo que a recepção pode passar.
-- Nulo quando não confere; {"blocked", "minutes"} quando há erros demais; {"choices"} quando a pessoa é cliente em mais de um lugar.
-- Acertar não zera os erros: senão, quem sabe o CPF poderia alternar acertos e palpites de senha sem nunca travar.
create function core.enter_customer(p_phone text, p_document text, p_secret text, p_new_password text, p_new_session bytea, p_customer uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hashed bytea := sha256(convert_to(p_phone, 'UTF8'));
  free_at timestamptz;
  secret text := p_secret;
  matched uuid[];
  open_ids uuid[];
  owner record;
  link uuid;
begin
  if p_phone is null or (p_document is null and p_secret is null) then return null; end if;
  if p_new_password is not null and p_new_password !~ '^[0-9]{6}$' then raise exception using errcode = '22023', message = 'A senha tem 6 números'; end if;
  perform core.lock_phone(p_phone);
  delete from core.code_attempts where tried_at < now() - interval '1 day';
  free_at := core.entry_free_at(hashed);
  if free_at is not null then
    return jsonb_build_object('blocked', true, 'minutes', ceil(extract(epoch from free_at - now()) / 60)::integer);
  end if;

  if p_document is not null then
    select array_agg(c.id), array_agg(c.id) filter (where w.customer_id is null) into matched, open_ids
    from core.customers c
    join core.customer_documents d on d.organization_id = c.organization_id and d.customer_id = c.id
    join core.organizations o on o.id = c.organization_id
    left join core.customer_passwords w on w.organization_id = c.organization_id and w.customer_id = c.id
    where c.phone = p_phone and d.document = p_document and o.active;
    if matched is null then
      insert into core.code_attempts (phone_hash) values (hashed);
      return null;
    end if;
    if open_ids is null then return jsonb_build_object('has_password', true); end if;
    if p_new_password is null then return jsonb_build_object('create_password', true); end if;
    insert into core.customer_passwords (organization_id, customer_id, password_hash)
    select c.organization_id, c.id, extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)) from core.customers c where c.id = any (open_ids);
    secret := p_new_password;
    matched := open_ids;
  else
    select array_agg(c.id) into matched
    from core.customers c
    join core.organizations o on o.id = c.organization_id
    left join core.customer_passwords w on w.organization_id = c.organization_id and w.customer_id = c.id
    left join core.customer_codes x on x.organization_id = c.organization_id and x.customer_id = c.id
    where c.phone = p_phone and o.active and (x.code = secret or w.password_hash = extensions.crypt(secret, w.password_hash));
    if matched is null then
      -- Sem senha neste número, gasta o mesmo tempo, para a demora não dizer quem é cliente.
      if not exists (select 1 from core.customers c join core.customer_passwords w on w.organization_id = c.organization_id and w.customer_id = c.id where c.phone = p_phone) then
        perform extensions.crypt(secret, extensions.gen_salt('bf', 10));
      end if;
      insert into core.code_attempts (phone_hash) values (hashed);
      return null;
    end if;
    -- Clínica nova da mesma pessoa, com o mesmo WhatsApp e CPF: passa a valer a senha que ela já usa.
    with added as (
      insert into core.customer_passwords (organization_id, customer_id, password_hash)
      select distinct on (c.id) c.organization_id, c.id, w.password_hash
      from core.customers k
      join core.customer_passwords w on w.organization_id = k.organization_id and w.customer_id = k.id and w.password_hash = extensions.crypt(secret, w.password_hash)
      join core.customer_documents kd on kd.organization_id = k.organization_id and kd.customer_id = k.id
      join core.customer_documents d on d.document = kd.document
      join core.customers c on c.organization_id = d.organization_id and c.id = d.customer_id and c.phone = p_phone
      join core.organizations o on o.id = c.organization_id and o.active
      where k.id = any (matched) and not exists (select 1 from core.customer_passwords n where n.organization_id = c.organization_id and n.customer_id = c.id)
      returning customer_id
    ) select matched || coalesce(array_agg(customer_id), '{}') into matched from added where customer_id <> all (matched);
  end if;

  if p_customer is not null then
    if p_customer <> all (matched) then
      insert into core.code_attempts (phone_hash) values (hashed);
      return null;
    end if;
    matched := array[p_customer];
  end if;
  if cardinality(matched) > 1 then
    return jsonb_build_object('choices', (
      select jsonb_agg(jsonb_build_object('id', c.id, 'organization', o.name, 'units', (
        select coalesce(jsonb_agg(u.name order by u.name), '[]') from core.customer_units x join core.units u on u.organization_id = x.organization_id and u.id = x.unit_id
        where x.organization_id = c.organization_id and x.customer_id = c.id)) order by o.name, c.created_at)
      from core.customers c join core.organizations o on o.id = c.organization_id where c.id = any (matched)));
  end if;
  -- created_by do link interno: quem cadastrou o CPF ou, sem CPF, quem gerou o código.
  select c.organization_id, c.id as customer_id, coalesce(d.created_by, x.created_by) as created_by, o.name, o.brand_color into strict owner
  from core.customers c
  join core.organizations o on o.id = c.organization_id
  left join core.customer_documents d on d.organization_id = c.organization_id and d.customer_id = c.id
  left join core.customer_codes x on x.organization_id = c.organization_id and x.customer_id = c.id
  where c.id = matched[1];
  -- A sessão nasce de um link interno, que ninguém recebe: assim as regras de validade e cancelamento são as mesmas.
  insert into core.access_links (organization_id, customer_id, token_hash, created_by, expires_at)
  values (owner.organization_id, owner.customer_id, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), owner.created_by, now() + interval '30 days')
  returning id into link;
  insert into core.access_sessions (organization_id, link_id, token_hash, expires_at) values (owner.organization_id, link, p_new_session, now() + interval '30 days');
  insert into core.access_events (organization_id, link_id, event) values (owner.organization_id, link, 'opened');
  return jsonb_build_object('organization', owner.name, 'brand_color', owner.brand_color);
end $$;

-- As entradas antigas aceitariam o CPF mesmo com a senha criada.
drop function core.enter_with_document(text, text, bytea, uuid);
drop function core.enter_with_code(text, text, bytea);

revoke all on function core.has_customer_password(uuid), core.reset_customer_password(uuid), core.forget_password_on_document_change(),
  core.enter_customer(text, text, text, text, bytea, uuid) from public;
grant execute on function core.has_customer_password(uuid), core.reset_customer_password(uuid), core.enter_customer(text, text, text, text, bytea, uuid) to fluy_api;
