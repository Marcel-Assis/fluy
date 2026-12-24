import type { PortalExam } from '@fluy/contracts/api';

/** Resultado que está no ar e ninguém abriu ainda. */
export const isNew = (exam: PortalExam) => !!exam.report_id && exam.opened === false;
/** Ainda falta alguma coisa do resultado. */
export const ongoing = (exam: PortalExam) => !exam.report_id || exam.report_pending;

/** Primeiro o que é novo, depois o que está em andamento, pela data mais próxima, e por fim os resultados já vistos. */
export function inOrder(exams: PortalExam[]): PortalExam[] {
  const place = (exam: PortalExam) => (isNew(exam) ? 0 : ongoing(exam) ? 1 : 2);
  const next = (exam: PortalExam) => exam.due_on ?? exam.scheduled_on ?? '9';
  return [...exams].sort((a, b) => place(a) - place(b)
    || (place(a) === 1 ? next(a).localeCompare(next(b)) : (b.published_at ?? '').localeCompare(a.published_at ?? '')));
}

/** Só o laudo, sem nada que a pessoa precise ler antes: dá para abrir direto da lista. */
export const onlyReport = (exam: PortalExam) => !!exam.report_id && exam.has_report && !exam.report_pending && !exam.image_ids.length && !exam.message && !exam.revised;
