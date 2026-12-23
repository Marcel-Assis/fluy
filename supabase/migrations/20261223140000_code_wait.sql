-- A entrada por código travada passa a dizer quantos minutos faltam. A resposta continua igual com ou sem cadastro neste celular.
create or replace function core.enter_with_code(p_phone text, p_code text, p_new_session bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hashed bytea := sha256(convert_to(p_phone, 'UTF8'));
  owner record;
  link uuid;
  free_at timestamptz;
begin
  if p_phone is null or p_code is null then return null; end if;
  perform core.lock_phone(p_phone);
  delete from core.code_attempts where tried_at < now() - interval '1 day';
  -- Cinco erros em 15 minutos ou 20 em um dia: libera quando o mais antigo deles sai da conta.
  select greatest(
    (select a.tried_at + interval '15 minutes' from core.code_attempts a where a.phone_hash = hashed order by a.tried_at desc offset 4 limit 1),
    (select a.tried_at + interval '1 day' from core.code_attempts a where a.phone_hash = hashed order by a.tried_at desc offset 19 limit 1)) into free_at;
  if free_at > now() then
    return jsonb_build_object('blocked', true, 'minutes', ceil(extract(epoch from free_at - now()) / 60)::integer);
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
