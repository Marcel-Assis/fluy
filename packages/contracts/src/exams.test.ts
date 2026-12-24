import { expect, test } from 'vitest';
import { dueDate, isDate, urgency } from './exams.ts';

const rule = { days: 2, businessDays: false, holidays: [] };

test('prazo em dias corridos e em dias úteis com feriado', () => {
  // 24/12/2026 é quinta-feira; 25/12 é feriado; 26 e 27 são fim de semana.
  expect(dueDate('2026-12-24', rule)).toBe('2026-12-26');
  expect(dueDate('2026-12-24', { days: 2, businessDays: true, holidays: ['2026-12-25'] })).toBe('2026-12-29');
  expect(dueDate('2026-12-24', { ...rule, days: 0 })).toBe('2026-12-24');
});

test('recusa datas e prazos inválidos', () => {
  expect(isDate('2026-02-30')).toBe(false);
  expect(() => dueDate('2026-02-30', rule)).toThrow(RangeError);
  expect(() => dueDate('2026-12-24', { ...rule, days: 1.5 })).toThrow(RangeError);
});

test('urgência separa atrasado, hoje, no prazo e sem realização', () => {
  const today = '2026-12-22';
  expect(urgency({ stage: 'processing', dueOn: '2026-12-21' }, today)).toBe('late');
  expect(urgency({ stage: 'processing', dueOn: today }, today)).toBe('today');
  expect(urgency({ stage: 'processing', dueOn: '2026-12-23' }, today)).toBe('on_time');
  expect(urgency({ stage: 'requested', dueOn: null }, today)).toBe('waiting');
  expect(urgency({ stage: 'published', dueOn: '2026-12-01' }, today)).toBe('published');
  // Só as imagens saíram: o laudo continua sendo cobrado.
  expect(urgency({ stage: 'published', dueOn: '2026-12-01', reportPending: true }, today)).toBe('late');
});
