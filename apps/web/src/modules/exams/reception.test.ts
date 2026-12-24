import type { ExamContact, ReceptionExam } from '@fluy/contracts/api';
import { expect, test } from 'vitest';
import { chaseMessage, receptionTasks } from './reception.ts';

const today = '2026-12-22';
const exam = (extra: Partial<ReceptionExam>): ReceptionExam => ({
  id: 'e1', version: 1, unitId: 'u', unit: 'Centro', pet: 'Thor', customerId: 'c1', tutor: 'Maria', phone: '11955550101', type: 'Radiografia', typeId: 't',
  responsibleKey: 'professional:p', responsible: 'Dra. Exemplo', mine: false, stage: 'published', scheduledOn: null, performedOn: '2026-12-15', performer: null, dueOn: '2026-12-16',
  reportId: 'r', publishedAt: '2026-12-18T12:00:00Z', imageIds: [], notifiedAt: null, seenAt: null, petId: 'p1', note: null, handedBy: null, hasReport: true, reportPending: false, message: null, lastContact: null, lastChase: null, ...extra,
});
const contact = (extra: Partial<ExamContact>): ExamContact => ({ id: 'k', examId: 'e1', kind: 'notified', note: null, followUpOn: null, by: 'Recepção', at: '2026-12-19T12:00:00Z', ...extra });
const returns = (...exams: ReceptionExam[]) => { const { now, later } = receptionTasks(exams, today); return [now, later].map((tasks) => tasks.map((task) => [task.customerId, task.exams.map((item) => item.id)])); };

test('resultado pronto não vira tarefa: ninguém precisa avisar o tutor', () => {
  expect(returns(exam({}), exam({ id: 'e2', customerId: 'c2', lastContact: contact({ kind: 'spoke' }) }))).toEqual([[], []]);
});

test('retorno combinado espera o dia, aparece uma vez por tutor e some se ele abrir sozinho', () => {
  const waiting = contact({ kind: 'no_answer', followUpOn: '2026-12-23' });
  const due = { ...waiting, followUpOn: today };
  expect(returns(exam({ lastContact: waiting }))).toEqual([[], [['c1', ['e1']]]]);
  expect(returns(exam({ lastContact: due }), exam({ id: 'e2', pet: 'Luna', lastContact: due }))).toEqual([[['c1', ['e1']]], []]);
  expect(returns(exam({ lastContact: due, seenAt: '2026-12-20T12:00:00Z' }))).toEqual([[], []]);
  // Prometido pela equipe: continua valendo mesmo com o resultado aberto.
  expect(returns(exam({ lastContact: contact({ kind: 'spoke', followUpOn: today }), seenAt: '2026-12-20T12:00:00Z' }))).toEqual([[['c1', ['e1']]], []]);
});

test('atrasados se juntam por quem deve o resultado, e a cobrança não cita o tutor', () => {
  const late = exam({ stage: 'processing', publishedAt: null, dueOn: '2026-12-20' });
  const { chases, now } = receptionTasks([late, exam({ ...late, id: 'e2', pet: 'Luna', customerId: 'c2' }), exam({ ...late, id: 'e3', dueOn: today })], today);
  expect(now).toEqual([]);
  // Só as imagens saíram: o laudo continua sendo cobrado.
  expect(receptionTasks([exam({ reportPending: true })], today).chases).toHaveLength(1);
  expect(chases.map((task) => [task.name, task.exams.map((item) => item.id)])).toEqual([['Dra. Exemplo', ['e1', 'e2']]]);
  const message = chaseMessage('Clínica Exemplo', chases[0]!.exams, today);
  expect(message).toContain('• Thor, Radiografia: atrasado há 2 dias');
  expect(message).not.toMatch(/Maria|95555/);
});
