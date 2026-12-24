-- Página do tutor: a clínica passa a saber se ele abriu o resultado, e não só a página, e ele fica sabendo do que mudou.
-- Primeira vez que o tutor abriu o laudo ou uma imagem de cada versão do resultado.
create table exams.result_openings (
  organization_id uuid not null,
  report_version_id uuid not null,
  opened_at timestamptz not null default now(),
  primary key (organization_id, report_version_id),
  foreign key (organization_id, report_version_id) references exams.report_versions (organization_id, id)
);
alter table exams.result_openings enable row level security;
alter table exams.result_openings force row level security;
create policy staff_organization on exams.result_openings to fluy_api
  using (organization_id = (select core.current_organization())) with check (organization_id = (select core.current_organization()));
create policy staff_unit on exams.result_openings as restrictive to fluy_api
  using (report_version_id in (select r.id from exams.report_versions r)) with check (report_version_id in (select r.id from exams.report_versions r));
revoke all on exams.result_openings from public;
grant select on exams.result_openings to fluy_api;

-- Quem já constava como visto continua assim.
insert into exams.result_openings (organization_id, report_version_id, opened_at)
select x.organization_id, x.id, x.seen from (
  select r.organization_id, r.id, exams.seen_at(e, r.published_at) as seen
  from exams.exams e join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published') x
where x.seen is not null;

-- Primeira vez que o tutor abriu o resultado que está no ar.
create or replace function exams.seen_at(e exams.exams, p_published timestamptz) returns timestamptz language sql stable set search_path = '' as $$
  select o.opened_at from exams.report_versions r
  join exams.result_openings o on o.organization_id = r.organization_id and o.report_version_id = r.id
  where e.stage = 'published' and r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published' and r.published_at = p_published
$$;

-- Registra a abertura e devolve o nome para o arquivo. A API chama depois de exams.portal_file aceitar o pedido;
-- o acesso é conferido de novo aqui.
create function exams.open_result(p_session_hash bytea, p_file uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare found_result record;
begin
  if not exists (select 1 from exams.portal_file(p_session_hash, p_file)) then return null; end if;
  select r.organization_id, r.id, b.name as pet, a.id is null as main into found_result
  from exams.report_versions r
  left join exams.attachments a on a.organization_id = r.organization_id and a.report_version_id = r.id and a.id = p_file
  join exams.exams e on e.organization_id = r.organization_id and e.id = r.exam_id
  join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
  where r.id = p_file or a.id = p_file;
  insert into exams.result_openings (organization_id, report_version_id) values (found_result.organization_id, found_result.id) on conflict do nothing;
  return case when found_result.main then 'Laudo de ' else 'Imagem de ' end || found_result.pet;
end $$;

-- O que mudou em cada exame, para a página do tutor. Só vale junto de exams.portal_exams, que define o que ele pode ver.
--   opened: já abriu o resultado que está no ar.
--   revised: abriu um resultado que a clínica depois retirou ou trocou.
--   first_due_on: a primeira previsão, quando ela mudou.
create function exams.portal_changes(p_session_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.id, jsonb_build_object(
    'opened', exists (select 1 from exams.report_versions r join exams.result_openings o on o.organization_id = r.organization_id and o.report_version_id = r.id
      where r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'),
    'revised', exists (select 1 from exams.report_versions r join exams.result_openings o on o.organization_id = r.organization_id and o.report_version_id = r.id
      where r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'withdrawn'
      -- O laudo que chega depois das imagens completa o resultado, não corrige.
      and not (e.stage = 'published' and exists (select 1 from core.audit_events a where a.organization_id = e.organization_id and a.entity_type = 'exam' and a.entity_id = e.id
        and a.metadata->>'report_version_id' = r.id::text and a.metadata->>'pending' = 'true'))),
    'first_due_on', case when e.original_due_on <> e.due_on then e.original_due_on end)), '{}')
  from core.session_customer(p_session_hash) s
  join exams.exams e on e.organization_id = s.organization_id and e.customer_id = s.customer_id and e.stage <> 'cancelled'
$$;
revoke all on function exams.open_result(bytea, uuid), exams.portal_changes(bytea) from public;
grant execute on function exams.open_result(bytea, uuid), exams.portal_changes(bytea) to fluy_api;
