-- Pedidos do titular (LGPD, art. 18): levar uma cópia dos próprios dados ou apagá-los. E limpeza diária do que não precisa mais ficar guardado.

-- Verdadeiro só para quem vê o tutor inteiro, em todas as unidades. Com menos que isso, a cópia sairia incompleta e a exclusão apagaria o que a pessoa não vê.
create function exams.sees_whole_customer(p_customer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.customers c where c.organization_id = core.current_organization() and c.id = p_customer)
    and not exists (select 1 from core.customer_units x where x.organization_id = core.current_organization() and x.customer_id = p_customer
      and x.unit_id not in (select core.staff_units()))
    and not exists (select 1 from exams.exams e where e.organization_id = core.current_organization() and e.customer_id = p_customer and not exams.staff_sees(e))
$$;

-- O CPF sai mascarado, porque a equipe não pode lê-lo de volta. As anotações internas dos exames ficam de fora.
create function exams.export_customer(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.customers');
  if not exams.sees_whole_customer(p_customer) then raise exception using errcode = '42501', message = 'Tutor indisponível'; end if;
  perform core.audit('customer', p_customer, 'data_exported');
  return (select jsonb_build_object(
    'organization', o.name, 'exportedAt', now(), 'name', c.name, 'phone', c.phone, 'createdAt', c.created_at,
    'document', (select '***.***.***-' || right(d.document, 2) from core.customer_documents d where d.organization_id = org and d.customer_id = c.id),
    'pets', (select coalesce(jsonb_agg(b.name order by b.name), '[]') from core.beneficiaries b where b.organization_id = org and b.customer_id = c.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('pet', b.name, 'type', e.rule_snapshot->>'type_name', 'unit', u.name, 'stage', e.stage,
        'responsible', coalesce(p.name, l.name), 'performedOn', e.performed_on, 'dueOn', e.due_on, 'publishedAt', r.published_at, 'message', r.message,
        'hasReport', r.object_key is not null, 'images', (select count(*) from exams.attachments a where a.organization_id = org and a.report_version_id = r.id))
        order by e.requested_on, e.created_at), '[]')
      from exams.exams e join core.beneficiaries b on b.organization_id = org and b.id = e.beneficiary_id
      join core.units u on u.organization_id = org and u.id = e.unit_id
      left join exams.professionals p on p.organization_id = org and p.id = e.professional_id
      left join exams.laboratories l on l.organization_id = org and l.id = e.laboratory_id
      left join exams.report_versions r on r.organization_id = org and r.exam_id = e.id and r.state = 'published'
      where e.organization_id = org and e.customer_id = c.id),
    'contacts', (select coalesce(jsonb_agg(jsonb_build_object('kind', k.kind, 'note', k.note, 'at', k.created_at) order by k.created_at), '[]')
      from exams.contacts k join exams.exams e on e.organization_id = org and e.id = k.exam_id
      where k.organization_id = org and e.customer_id = c.id and k.kind <> 'chased'),
    'entries', (select coalesce(jsonb_agg(v.created_at order by v.created_at), '[]') from core.access_events v
      join core.access_links k on k.organization_id = org and k.id = v.link_id
      where v.organization_id = org and k.customer_id = c.id and v.event = 'opened'))
  from core.customers c join core.organizations o on o.id = c.organization_id where c.organization_id = org and c.id = p_customer);
end $$;

-- Apaga o tutor, os pets, os exames e os acessos, e devolve os arquivos para a API apagar na mesma transação.
-- A auditoria continua dizendo quem fez o quê e quando, mas perde motivos e detalhes, que podiam ter nomes. O motivo da exclusão fica.
create function exams.erase_customer(p_customer uuid, p_reason text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  why text := nullif(trim(p_reason), '');
  exam_ids uuid[];
  report_ids uuid[];
  link_ids uuid[];
  pet_ids uuid[];
  files text[];
  number text;
begin
  perform core.require_permission('core.manage');
  if why is null or length(why) > 240 then raise exception using errcode = '22023', message = 'Informe o motivo'; end if;
  -- A trava impede que um exame novo entre no meio: ele também aponta para este cadastro.
  select phone into number from core.customers where organization_id = org and id = p_customer for update;
  if not found or not exams.sees_whole_customer(p_customer) then raise exception using errcode = '42501', message = 'Tutor indisponível'; end if;
  select coalesce(array_agg(id), '{}') into exam_ids from exams.exams where organization_id = org and customer_id = p_customer;
  select coalesce(array_agg(id), '{}') into report_ids from exams.report_versions where organization_id = org and exam_id = any (exam_ids);
  select coalesce(array_agg(id), '{}') into link_ids from core.access_links where organization_id = org and customer_id = p_customer;
  select coalesce(array_agg(id), '{}') into pet_ids from core.beneficiaries where organization_id = org and customer_id = p_customer;
  select coalesce(array_agg(f.object_key), '{}') into files from (
    select object_key from exams.report_versions where organization_id = org and id = any (report_ids) and object_key is not null
    union all select object_key from exams.attachments where organization_id = org and report_version_id = any (report_ids)) f;
  delete from exams.result_openings where organization_id = org and report_version_id = any (report_ids);
  delete from exams.attachments where organization_id = org and report_version_id = any (report_ids);
  delete from exams.report_versions where organization_id = org and id = any (report_ids);
  delete from exams.contacts where organization_id = org and exam_id = any (exam_ids);
  delete from exams.exams where organization_id = org and id = any (exam_ids);
  delete from core.customer_documents where organization_id = org and customer_id = p_customer;
  delete from core.customer_codes where organization_id = org and customer_id = p_customer;
  delete from core.customer_passwords where organization_id = org and customer_id = p_customer;
  delete from core.access_events where organization_id = org and link_id = any (link_ids);
  delete from core.access_sessions where organization_id = org and link_id = any (link_ids);
  delete from core.access_links where organization_id = org and id = any (link_ids);
  delete from core.customer_units where organization_id = org and customer_id = p_customer;
  delete from core.beneficiaries where organization_id = org and customer_id = p_customer;
  delete from core.customers where organization_id = org and id = p_customer;
  delete from core.idempotency_keys where organization_id = org and response->>'customer_id' = p_customer::text;
  -- O mesmo número pode ser de um tutor de outra clínica, e a trava de tentativas é dos dois.
  if not exists (select 1 from core.customers where phone = number) then
    delete from core.code_attempts where phone_hash = sha256(convert_to(number, 'UTF8'));
  end if;
  update core.audit_events set reason = null, metadata = '{}' where organization_id = org and entity_id = any (exam_ids || pet_ids || p_customer);
  perform core.audit('customer', p_customer, 'erased', why, jsonb_build_object('exams', cardinality(exam_ids), 'files', cardinality(files)));
  return files;
end $$;

-- Limpeza diária, em todas as empresas. Exames, laudos e auditoria não entram: quem decide o prazo deles é a clínica.
-- Um ano de registro de acesso passa dos seis meses que o Marco Civil da Internet (art. 15) pede.
create function core.purge_expired() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from core.access_sessions where expires_at < now() - interval '30 days';
  delete from core.access_events where created_at < now() - interval '1 year';
  delete from core.access_links l where least(l.expires_at, coalesce(l.revoked_at, l.expires_at)) < now() - interval '1 year'
    and not exists (select 1 from core.access_sessions s where s.organization_id = l.organization_id and s.link_id = l.id)
    and not exists (select 1 from core.access_events v where v.organization_id = l.organization_id and v.link_id = l.id);
  delete from core.idempotency_keys where created_at < now() - interval '30 days';
  delete from core.code_attempts where tried_at < now() - interval '1 day';
end $$;

revoke all on function exams.sees_whole_customer(uuid), exams.export_customer(uuid), exams.erase_customer(uuid, text), core.purge_expired() from public;
grant execute on function exams.export_customer(uuid), exams.erase_customer(uuid, text), core.purge_expired() to fluy_api;
