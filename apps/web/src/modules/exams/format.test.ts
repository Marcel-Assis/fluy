import { expect, test } from 'vitest';
import { dueText, plain, scheduleText } from './format.ts';

test('texto do prazo', () => {
  const today = '2026-12-31';
  expect(['2026-12-27', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-06'].map((due) => dueText(due, today)))
    .toEqual(['Atrasado há 4 dias', 'Atrasado há 1 dia', 'Vence hoje', 'Vence amanhã', 'Faltam 6 dias']);
});

test('situação do exame ainda não feito', () => {
  expect([null, '2026-12-30', '2026-12-31', '2027-01-05'].map((day) => scheduleText(day, '2026-12-31')))
    .toEqual(['Sem data marcada', 'Já foi feito?', 'Marcado para hoje', 'Marcado para 05/01']);
});

test('nomes se comparam sem acento nem maiúscula', () => {
  expect(plain('Ecocardiografía ÇÃO')).toBe('ecocardiografia cao');
});
