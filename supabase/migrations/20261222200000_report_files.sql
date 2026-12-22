-- Envio de arquivos. A API confere formato e antivírus antes de chamar; o nome no armazenamento nasce aqui, nunca no navegador.
create function exams.add_report(p_exam uuid, p_checksum bytea, p_bytes bigint) returns table (id uuid, object_key text)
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
  if exam_stage not in ('processing', 'review', 'published') then
    raise exception using errcode = '22023', message = 'O exame precisa estar feito antes de receber o laudo';
  end if;
  path := org || '/' || p_exam || '/' || file || '.pdf';
  insert into exams.report_versions (organization_id, id, exam_id, number, object_key, checksum, bytes, verified_at, created_by)
  values (org, file, p_exam, (select coalesce(max(v.number), 0) + 1 from exams.report_versions v where v.organization_id = org and v.exam_id = p_exam),
    path, p_checksum, p_bytes, now(), staff);
  return query select file, path;
end $$;

create function exams.add_image(p_report uuid, p_media_type text, p_checksum bytea, p_bytes bigint) returns table (id uuid, object_key text)
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  file uuid := gen_random_uuid();
  path text;
  exam uuid;
  total integer;
begin
  perform core.require_permission('exams.publish');
  -- Depois de publicado, o conjunto não muda: para acrescentar imagem é preciso substituir o laudo.
  select v.exam_id into exam from exams.report_versions v
  where v.organization_id = org and v.id = p_report and v.state = 'staged' for update;
  if not found then raise exception using errcode = '42501', message = 'Laudo indisponível'; end if;
  select count(*) into total from exams.attachments a where a.organization_id = org and a.report_version_id = p_report;
  if total >= 30 then raise exception using errcode = '22023', message = 'O limite é de 30 imagens por laudo'; end if;
  path := org || '/' || exam || '/' || p_report || '/' || file;
  insert into exams.attachments (organization_id, id, report_version_id, position, object_key, media_type, checksum, bytes, verified_at)
  values (org, file, p_report, total + 1, path, p_media_type, p_checksum, p_bytes, now());
  return query select file, path;
end $$;

revoke all on function exams.add_report(uuid, bytea, bigint), exams.add_image(uuid, text, bytea, bigint) from public;
grant execute on function exams.add_report(uuid, bytea, bigint), exams.add_image(uuid, text, bytea, bigint) to fluy_api;
grant insert on exams.report_versions, exams.attachments to fluy_api;
