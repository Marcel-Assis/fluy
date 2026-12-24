-- Cópia de segurança diária do banco e dos arquivos, fora do Supabase. A API grava no R2 da Cloudflare. Ver docs/exames/copia-de-seguranca.md.
-- Quem copia lê todas as empresas. Por isso tem papel próprio: o da API continua sem conseguir.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'fluy_backup') then
    create role fluy_backup nologin noinherit nobypassrls;
  end if;
end $$;
grant fluy_backup to fluy_login with inherit false, set true;

create schema backup;
revoke all on schema backup from public;
alter default privileges in schema backup revoke execute on functions from public;
grant usage on schema backup to fluy_backup, fluy_api;

create table backup.runs (
  id uuid primary key default gen_random_uuid(),
  object_key text not null,
  bytes bigint not null check (bytes > 0),
  finished_at timestamptz not null default now()
);
create index runs_finished_idx on backup.runs (finished_at desc);
create table backup.files (
  object_key text primary key,
  copied_at timestamptz not null default now(),
  -- Quando o arquivo deixou de existir no sistema. A cópia dele vence 30 dias depois, junto com as do banco.
  gone_since timestamptz
);
alter table backup.runs enable row level security;
alter table backup.runs force row level security;
alter table backup.files enable row level security;
alter table backup.files force row level security;

-- Todo laudo e imagem que o sistema aceitou.
create function backup.stored_files() returns table (object_key text, checksum bytea, bytes bigint, stored_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.object_key, r.checksum, r.bytes, r.verified_at from exams.report_versions r where r.object_key is not null and r.verified_at is not null
  union all
  select a.object_key, a.checksum, a.bytes, a.verified_at from exams.attachments a where a.verified_at is not null
$$;

-- Uma cópia do banco por dia (UTC). Se falhar, a próxima hora tenta de novo.
create function backup.is_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from backup.runs where finished_at >= date_trunc('day', now(), 'UTC'))
$$;

-- Uma linha de JSON por tabela, e uma final que prova que a cópia está inteira. Tabela nova entra sozinha.
-- STABLE faz todas as leituras verem o mesmo instante. Ficam de fora sessões e controles que não devem voltar.
-- Das contas da equipe vão só identificador e endereço: as senhas ficam no servidor de login.
create function backup.dump() returns table (line text)
language plpgsql stable security definer set search_path = '' as $$
declare
  item record;
  total integer := 1;
begin
  return query select jsonb_build_object('table', 'auth.users', 'rows', coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email)), '[]'))::text
    from auth.users u where exists (select 1 from core.memberships m where m.user_id = u.id);
  for item in select n.nspname, c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('core', 'exams') and c.relkind = 'r'
      and n.nspname || '.' || c.relname not in ('core.access_sessions', 'core.code_attempts', 'core.idempotency_keys')
    order by 1, 2
  loop
    total := total + 1;
    return query execute format('select jsonb_build_object(''table'', %L, ''rows'', coalesce(jsonb_agg(to_jsonb(t)), ''[]''))::text from %I.%I t',
      item.nspname || '.' || item.relname, item.nspname, item.relname);
  end loop;
  return query select jsonb_build_object('end', true, 'tables', total, 'at', now())::text;
end $$;

create function backup.record_run(p_key text, p_bytes bigint) returns void
language sql security definer set search_path = '' as $$
  insert into backup.runs (object_key, bytes) values (p_key, p_bytes);
  delete from backup.runs where finished_at < now() - interval '90 days';
$$;

-- Em ordem aleatória, para um arquivo com defeito não segurar os outros.
create function backup.files_to_copy(p_limit integer) returns table (object_key text, checksum text, bytes bigint)
language sql volatile security definer set search_path = '' as $$
  select s.object_key, encode(s.checksum, 'hex'), s.bytes from backup.stored_files() s
  where not exists (select 1 from backup.files f where f.object_key = s.object_key) order by random() limit p_limit
$$;

create function backup.record_files(p_keys text[]) returns void
language sql security definer set search_path = '' as $$
  insert into backup.files (object_key) select unnest(p_keys) on conflict (object_key) do update set copied_at = now(), gone_since = null
$$;

-- Marca o que sumiu do sistema e devolve o que já passou de 30 dias. O prazo também protege de uma exclusão por engano.
create function backup.expired_files(p_limit integer) returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  update backup.files f set gone_since = now() where f.gone_since is null and not exists (select 1 from backup.stored_files() s where s.object_key = f.object_key);
  update backup.files f set gone_since = null where f.gone_since is not null and exists (select 1 from backup.stored_files() s where s.object_key = f.object_key);
  return query select f.object_key from backup.files f where f.gone_since < now() - interval '30 days' limit p_limit;
end $$;

create function backup.forget_files(p_keys text[]) returns void
language sql security definer set search_path = '' as $$
  delete from backup.files where object_key = any (p_keys)
$$;

-- Só diz se está em dia, sem dado de nenhuma empresa. Folga de 30 horas: a cópia é diária e pode precisar de novas tentativas.
create function backup.status() returns table (copied_at timestamptz, late boolean)
language sql stable security definer set search_path = '' as $$
  select r.last, coalesce(r.last < now() - interval '30 hours', true) or exists (
    select 1 from backup.stored_files() s where s.stored_at < now() - interval '30 hours'
      and not exists (select 1 from backup.files f where f.object_key = s.object_key))
  from (select max(finished_at) as last from backup.runs) r
$$;

-- A exclusão de exams.erase_customer, separada das permissões, para a restauração repetir as que foram feitas depois da cópia.
create function exams.delete_customer_data(org uuid, p_customer uuid) returns table (files text[], exam_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  exam_ids uuid[];
  report_ids uuid[];
  link_ids uuid[];
  pet_ids uuid[];
  number text;
begin
  select phone into number from core.customers where organization_id = org and id = p_customer;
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
  exam_count := cardinality(exam_ids);
  return next;
end $$;

create or replace function exams.erase_customer(p_customer uuid, p_reason text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  why text := nullif(trim(p_reason), '');
  erased record;
begin
  perform core.require_permission('core.manage');
  if why is null or length(why) > 240 then raise exception using errcode = '22023', message = 'Informe o motivo'; end if;
  -- A trava impede que um exame novo entre no meio: ele também aponta para este cadastro.
  perform 1 from core.customers where organization_id = org and id = p_customer for update;
  if not found or not exams.sees_whole_customer(p_customer) then raise exception using errcode = '42501', message = 'Tutor indisponível'; end if;
  select * into erased from exams.delete_customer_data(org, p_customer);
  perform core.audit('customer', p_customer, 'erased', why, jsonb_build_object('exams', erased.exam_count, 'files', cardinality(erased.files)));
  return erased.files;
end $$;

revoke all on function exams.delete_customer_data(uuid, uuid) from public;
revoke all on all functions in schema backup from public;
grant execute on function backup.is_due(), backup.dump(), backup.record_run(text, bigint), backup.files_to_copy(integer), backup.record_files(text[]),
  backup.expired_files(integer), backup.forget_files(text[]) to fluy_backup;
grant execute on function backup.status() to fluy_api;
