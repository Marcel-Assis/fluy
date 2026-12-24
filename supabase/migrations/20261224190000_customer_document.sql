-- Entrada do cliente pelo site com o WhatsApp e o CPF, por decisão do fundador em 24/12/2026: a equipe não envia mais mensagens.
-- O CPF não é segredo. A defesa é o limite de tentativas por celular, o mesmo do código fixo, e a equipe não consegue lê-lo de volta.
create table core.customer_documents (
  organization_id uuid not null,
  customer_id uuid not null,
  document text not null check (document ~ '^[0-9]{11}$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, customer_id),
  foreign key (organization_id, customer_id) references core.customers (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id)
);
-- Sem política: só as funções abaixo leem esta tabela.
alter table core.customer_documents enable row level security;
alter table core.customer_documents force row level security;
revoke all on core.customer_documents from public;

create function core.has_customer_document(p_customer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.customer_documents where organization_id = core.current_organization() and customer_id = p_customer)
$$;

-- Cadastros da empresa com este CPF. Quem chama ainda filtra pelo que a pessoa da equipe vê.
create function core.customers_by_document(p_document text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select customer_id from core.customer_documents where organization_id = core.current_organization() and document = p_document
$$;

-- Guarda o CPF. Sem p_replace, quem já tem um fica como está. Trocar cancela links e sessões, porque o anterior podia ser de outra pessoa.
-- A API confere antes se a pessoa da equipe vê este cliente.
create function core.set_customer_document(p_customer uuid, p_document text, p_replace boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.current_staff();
  before text;
begin
  if p_replace then perform core.require_permission('core.customers'); end if;
  if p_document is null or p_document !~ '^[0-9]{11}$' then raise exception using errcode = '22023', message = 'CPF inválido'; end if;
  perform 1 from core.customers where organization_id = org and id = p_customer for update;
  if not found or staff is null then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  select document into before from core.customer_documents where organization_id = org and customer_id = p_customer;
  if before = p_document or (before is not null and not p_replace) then return; end if;
  insert into core.customer_documents (organization_id, customer_id, document, created_by) values (org, p_customer, p_document, staff)
  on conflict (organization_id, customer_id) do update set document = excluded.document, created_by = excluded.created_by, created_at = now();
  if before is not null then
    update core.access_links set revoked_at = now() where organization_id = org and customer_id = p_customer and revoked_at is null;
  end if;
  -- O número não vai para a auditoria.
  perform core.audit('customer', p_customer, case when before is null then 'document_added' else 'document_changed' end);
end $$;

-- Quando o celular volta a poder tentar. Nulo se já pode: cinco erros em 15 minutos ou 20 em um dia travam.
create function core.entry_free_at(p_phone_hash bytea) returns timestamptz language sql stable set search_path = '' as $$
  select nullif(greatest(
    (select a.tried_at + interval '15 minutes' from core.code_attempts a where a.phone_hash = p_phone_hash order by a.tried_at desc offset 4 limit 1),
    (select a.tried_at + interval '1 day' from core.code_attempts a where a.phone_hash = p_phone_hash order by a.tried_at desc offset 19 limit 1),
    now()), now())
$$;

-- Nulo quando não confere; {"blocked", "minutes"} quando há erros demais; {"choices"} quando a pessoa é cliente em mais de um lugar.
create function core.enter_with_document(p_phone text, p_document text, p_new_session bytea, p_customer uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hashed bytea := sha256(convert_to(p_phone, 'UTF8'));
  free_at timestamptz;
  total integer;
  owner record;
  link uuid;
begin
  if p_phone is null or p_document is null then return null; end if;
  perform core.lock_phone(p_phone);
  delete from core.code_attempts where tried_at < now() - interval '1 day';
  free_at := core.entry_free_at(hashed);
  if free_at is not null then
    return jsonb_build_object('blocked', true, 'minutes', ceil(extract(epoch from free_at - now()) / 60)::integer);
  end if;
  select count(*) into total from core.customers c
  join core.customer_documents d on d.organization_id = c.organization_id and d.customer_id = c.id
  join core.organizations o on o.id = c.organization_id
  where c.phone = p_phone and d.document = p_document and o.active and (p_customer is null or c.id = p_customer);
  if total = 0 then
    insert into core.code_attempts (phone_hash) values (hashed);
    return null;
  end if;
  delete from core.code_attempts where phone_hash = hashed;
  if total > 1 then
    return jsonb_build_object('choices', (
      select jsonb_agg(jsonb_build_object('id', c.id, 'organization', o.name, 'units', (
        select coalesce(jsonb_agg(u.name order by u.name), '[]') from core.customer_units x join core.units u on u.organization_id = x.organization_id and u.id = x.unit_id
        where x.organization_id = c.organization_id and x.customer_id = c.id)) order by o.name, c.created_at)
      from core.customers c
      join core.customer_documents d on d.organization_id = c.organization_id and d.customer_id = c.id
      join core.organizations o on o.id = c.organization_id
      where c.phone = p_phone and d.document = p_document and o.active));
  end if;
  select c.organization_id, c.id as customer_id, d.created_by, o.name, o.brand_color into owner from core.customers c
  join core.customer_documents d on d.organization_id = c.organization_id and d.customer_id = c.id
  join core.organizations o on o.id = c.organization_id
  where c.phone = p_phone and d.document = p_document and o.active and (p_customer is null or c.id = p_customer);
  -- Como na entrada por código, a sessão nasce de um link interno, que ninguém recebe.
  insert into core.access_links (organization_id, customer_id, token_hash, created_by, expires_at)
  values (owner.organization_id, owner.customer_id, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), owner.created_by, now() + interval '30 days')
  returning id into link;
  insert into core.access_sessions (organization_id, link_id, token_hash, expires_at) values (owner.organization_id, link, p_new_session, now() + interval '30 days');
  insert into core.access_events (organization_id, link_id, event) values (owner.organization_id, link, 'opened');
  return jsonb_build_object('organization', owner.name, 'brand_color', owner.brand_color);
end $$;

revoke all on function core.has_customer_document(uuid), core.customers_by_document(text), core.set_customer_document(uuid, text, boolean), core.entry_free_at(bytea),
  core.enter_with_document(text, text, bytea, uuid) from public;
grant execute on function core.has_customer_document(uuid), core.customers_by_document(text), core.set_customer_document(uuid, text, boolean),
  core.enter_with_document(text, text, bytea, uuid) to fluy_api;
