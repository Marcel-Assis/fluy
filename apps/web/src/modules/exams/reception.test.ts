import type { ExamContact, ReceptionExam } from '@fluy/contracts/api';
import { expect, test } from 'vitest';
import { chaseMessage, receptionTasks } from './reception.ts';

const now = new Date('2026-12-22T15:00:00Z'), today = '2026-12-22';
const exam = (extra: Partial<ReceptionExam>): ReceptionExam => ({
  id: 'e1', version: 1, unitId: 'u', unit: 'Centro', pet: 'Thor', customerId: 'c1', tutor: 'Maria', phone: '11955550101', type: 'Radiografia', typeId: 't',
  responsibleKey: 'professional:p', responsible: 'Dra. Exemplo', mine: false, stage: 'published', scheduledOn: null, performedOn: '2026-12-15', performer: null, dueOn: '2026-12-16',
  reportId: 'r', publishedAt: '2026-12-18T12:00:00Z', imageIds: [], notifiedAt: null, seenAt: null, lastContact: null, lastChase: null, ...extra,
});
const contact = (extra: Partial<ExamContact>): ExamContact => ({ id: 'k', examId: 'e1', kind: 'notified', note: null, followUpOn: null, by: 'Recepção', at: '2026-12-19T12:00:00Z', ...extra });
const reasons = (...exams: ReceptionExam[]) => receptionTasks(exams, today, now).tutors.map((task) => [task.reason, task.exams.map((item) => item.id)]);

test('tutor com dois resultados aparece uma vez só', () => {
  expect(reasons(exam({}), exam({ id: 'e2', pet: 'Luna' }))).toEqual([['ready', ['e1', 'e2']]]);
});

test('avisado que não abriu volta depois de dois dias, e um novo aviso recomeça a espera', () => {
  const notifiedAt = '2026-12-19T12:00:00Z';
  expect(reasons(exam({ notifiedAt }))).toEqual([['unopened', ['e1']]]);
  expect(reasons(exam({ notifiedAt: '2026-12-21T12:00:00Z' }))).toEqual([]);
  expect(reasons(exam({ notifiedAt, lastContact: contact({ at: '2026-12-22T12:00:00Z' }) }))).toEqual([]);
  expect(reasons(exam({ notifiedAt, lastContact: contact({ kind: 'spoke', at: '2026-12-20T09:00:00Z' }) }))).toEqual([]);
  expect(reasons(exam({ notifiedAt, seenAt: '2026-12-19T13:00:00Z' }))).toEqual([]);
});

test('retorno combinado espera o dia, a menos que saia resultado novo ou o tutor abra sozinho', () => {
  const waiting = contact({ kind: 'no_answer', followUpOn: '2026-12-23' });
  expect(reasons(exam({ lastContact: waiting }))).toEqual([['later', ['e1']]]);
  expect(reasons(exam({ lastContact: waiting, publishedAt: '2026-12-20T12:00:00Z' }))).toEqual([['ready', ['e1']]]);
  expect(reasons(exam({ lastContact: { ...waiting, followUpOn: today } }))).toEqual([['return', ['e1']]]);
  expect(reasons(exam({ lastContact: { ...waiting, followUpOn: today }, seenAt: '2026-12-20T12:00:00Z' }))).toEqual([]);
  // Prometido pela equipe: continua valendo mesmo com o resultado aberto.
  expect(reasons(exam({ lastContact: contact({ kind: 'spoke', followUpOn: today }), seenAt: '2026-12-20T12:00:00Z' }))).toEqual([['return', ['e1']]]);
});

test('atrasados se juntam por quem deve o resultado, e a cobrança não cita o tutor', () => {
  const late = exam({ stage: 'processing', publishedAt: null, dueOn: '2026-12-20' });
  const { chases, tutors } = receptionTasks([late, exam({ ...late, id: 'e2', pet: 'Luna', customerId: 'c2' }), exam({ ...late, id: 'e3', dueOn: today })], today, now);
  expect(tutors).toEqual([]);
  expect(chases.map((task) => [task.name, task.exams.map((item) => item.id)])).toEqual([['Dra. Exemplo', ['e1', 'e2']]]);
  const message = chaseMessage('Clínica Exemplo', chases[0]!.exams, today);
  expect(message).toContain('• Thor, Radiografia: atrasado há 2 dias');
  expect(message).not.toMatch(/Maria|95555/);
});
