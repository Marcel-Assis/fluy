import { expect, test } from 'vitest';
import { dueText, matches } from './format.ts';

test('texto do prazo', () => {
  const today = '2026-12-31';
  expect(['2026-12-27', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-06', null].map((due) => dueText(due, today)))
    .toEqual(['Atrasado há 4 dias', 'Atrasado há 1 dia', 'Vence hoje', 'Vence amanhã', 'Faltam 6 dias', 'Sem prazo ainda']);
});

test('busca por nome sem acento e por celular formatado', () => {
  const exam = { pet: 'Thór', tutor: 'João Mendes', phone: '11955550101', type: 'Radiografia' };
  for (const term of ['', 'thor', 'JOAO', '95555-0101', '(11) 9555']) expect(matches(exam, term), term).toBe(true);
  for (const term of ['luna', '0202', '1']) expect(matches(exam, term), term).toBe(false);
});
