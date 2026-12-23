-- Desfaz um “Já foi feito” marcado por engano: o exame volta para “A fazer”, com a data marcada que tinha.
-- Só vale enquanto essa for a última mudança do exame e nenhum resultado tiver saído, para não apagar trabalho de outra pessoa.
create function exams.undo_perform(p_exam uuid, p_expected bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  e exams.exams%rowtype;
  last_action text;
begin
  perform core.require_permission('exams.manage');
  e := exams.lock_exam(p_exam, p_expected);
  select a.action into last_action from core.audit_events a
  where a.organization_id = e.organization_id and a.entity_type = 'exam' and a.entity_id = e.id order by a.created_at desc limit 1;
  if e.stage <> 'processing' or last_action is distinct from 'perform'
    or exists (select 1 from exams.report_versions r where r.organization_id = e.organization_id and r.exam_id = e.id) then
    raise exception using errcode = '22023', message = 'Não dá mais para desfazer. Use “Alterar” para corrigir o exame';
  end if;
  update exams.exams set stage = 'requested', performed_on = null, due_on = null, original_due_on = null,
    performer_professional_id = null, performer_laboratory_id = null, version = version + 1, updated_at = now()
  where organization_id = e.organization_id and id = e.id;
  perform core.audit('exam', e.id, 'perform_undone', null, jsonb_build_object('before', jsonb_build_object('performed_on', e.performed_on, 'due_on', e.due_on,
    'performer_professional_id', e.performer_professional_id, 'performer_laboratory_id', e.performer_laboratory_id)));
  return e.version + 1;
end $$;
revoke all on function exams.undo_perform(uuid, bigint) from public;
grant execute on function exams.undo_perform(uuid, bigint) to fluy_api;
