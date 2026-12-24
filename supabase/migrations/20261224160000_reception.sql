-- Dia a dia da recepção: o que já foi falado com o tutor, quando ligar de novo e o que já foi cobrado de quem deve o resultado.
-- O contato nasce sempre de um exame, e segue as regras dele: quem não vê o exame não vê o contato.
create table exams.contacts (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  exam_id uuid not null,
  -- notified: o tutor foi avisado do resultado. spoke: outra conversa. no_answer: tentou e não conseguiu.
  -- chased: cobrança a quem precisa enviar o resultado, não ao tutor.
  kind text not null check (kind in ('notified', 'spoke', 'no_answer', 'chased')),
  note text check (length(trim(note)) between 1 and 500),
  -- Dia combinado para falar de novo. Vale só no contato mais recente do tutor.
  follow_up_on date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, exam_id) references exams.exams (organization_id, id),
  foreign key (organization_id, created_by) references core.memberships (organization_id, user_id),
  check (kind <> 'chased' or follow_up_on is null)
);
create index contacts_exam_idx on exams.contacts (organization_id, exam_id, created_at desc);

alter table exams.contacts enable row level security;
alter table exams.contacts force row level security;
create policy staff_organization on exams.contacts to fluy_api
  using (organization_id = (select core.current_organization())) with check (organization_id = (select core.current_organization()));
create policy staff_exam on exams.contacts as restrictive to fluy_api
  using (exam_id in (select e.id from exams.exams e)) with check (exam_id in (select e.id from exams.exams e));
revoke all on exams.contacts from public;
grant select, insert on exams.contacts to fluy_api;

-- O link mostra tudo o que está pronto para o tutor, então um aviso vale para todos os resultados dele que a pessoa vê.
create function exams.log_contact(p_exam uuid, p_kind text, p_note text, p_follow_up date) returns integer
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('core.links');
  customer uuid;
  today date;
  total integer := 0;
begin
  if p_kind is null or p_kind not in ('notified', 'spoke', 'no_answer') then
    raise exception using errcode = '22023', message = 'Escolha como foi o contato';
  end if;
  select e.customer_id into customer from exams.exams e where e.organization_id = org and e.id = p_exam;
  if not found then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
  select (now() at time zone o.timezone)::date into today from core.organizations o where o.id = org;
  if p_follow_up < today or p_follow_up > today + 365 then
    raise exception using errcode = '22023', message = 'O dia de falar de novo precisa ser de hoje em diante, em até um ano';
  end if;
  insert into exams.contacts (organization_id, exam_id, kind, note, follow_up_on, created_by)
  values (org, p_exam, p_kind, nullif(trim(p_note), ''), p_follow_up, staff);
  if p_kind = 'notified' then
    update exams.exams e set notified_at = now()
    where e.organization_id = org and e.customer_id = customer and e.stage = 'published' and e.notified_at is null;
    get diagnostics total = row_count;
    perform core.audit('customer', customer, 'notified', null, jsonb_build_object('exam_id', p_exam, 'total', total));
  end if;
  return total;
end $$;
create or replace function exams.mark_notified(p_exam uuid) returns integer language sql set search_path = '' as $$
  select exams.log_contact(p_exam, 'notified', null, null)
$$;

-- Uma cobrança por exame, para cada um mostrar quando foi cobrado, mesmo que mude de responsável.
create function exams.chase(p_exams uuid[]) returns void language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('exams.view_all');
  total integer;
begin
  if coalesce(cardinality(p_exams), 0) not between 1 and 200 then
    raise exception using errcode = '22023', message = 'Escolha os exames';
  end if;
  insert into exams.contacts (organization_id, exam_id, kind, created_by)
  select org, e.id, 'chased', staff from exams.exams e where e.organization_id = org and e.id = any (p_exams) and e.stage in ('processing', 'published');
  get diagnostics total = row_count;
  if total <> cardinality(p_exams) then raise exception using errcode = '42501', message = 'Exame indisponível'; end if;
end $$;

create function core.rename_customer(p_customer uuid, p_expected bigint, p_name text) returns bigint
language plpgsql set search_path = '' as $$
declare
  org uuid := core.current_organization();
  before core.customers%rowtype;
begin
  perform core.require_permission('core.customers');
  select * into before from core.customers where organization_id = org and id = p_customer for update;
  if not found then raise exception using errcode = '42501', message = 'Cliente indisponível'; end if;
  if before.version is distinct from p_expected then
    raise exception using errcode = 'FL003', message = 'Cadastro alterado por outra pessoa';
  end if;
  update core.customers set name = nullif(trim(p_name), ''), version = version + 1, updated_at = now() where organization_id = org and id = p_customer;
  perform core.audit('customer', p_customer, 'renamed', null, jsonb_build_object('before', before.name));
  return before.version + 1;
end $$;

revoke all on function exams.log_contact(uuid, text, text, date), exams.chase(uuid[]), core.rename_customer(uuid, bigint, text) from public;
grant execute on function exams.log_contact(uuid, text, text, date), exams.chase(uuid[]), core.rename_customer(uuid, bigint, text) to fluy_api;
