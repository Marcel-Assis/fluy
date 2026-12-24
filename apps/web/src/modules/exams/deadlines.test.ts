import { expect, test } from 'vitest';
import { deadlineChoices } from './deadlines.ts';

const pairs = (...input: Parameters<typeof deadlineChoices>) => deadlineChoices(...input).map(({ label, date }) => [label, date]);

test('prazos de um toque em dias corridos e em semana sem feriado', () => {
  // 21/12/2026 é segunda-feira.
  const plain = [['Amanhã', '2026-12-22'], ['Em 2 dias', '2026-12-23'], ['Em 1 semana', '2026-12-28']];
  expect(pairs('2026-12-21', true, ['2026-12-25'])).toEqual(plain);
  expect(pairs('2026-12-21', false, [])).toEqual(plain);
  expect(pairs('2026-12-24', false, ['2026-12-25'])).toEqual([['Amanhã', '2026-12-25'], ['Em 2 dias', '2026-12-26'], ['Em 1 semana', '2026-12-31']]);
});

test('em dias úteis, pula fim de semana e feriado e muda o nome do botão', () => {
  expect(pairs('2026-12-24', true, ['2026-12-25', '2027-01-01'])).toEqual([['Próximo dia útil', '2026-12-28'], ['Em 2 dias úteis', '2026-12-29'], ['Em 1 semana', '2026-12-31']]);
  expect(pairs('2026-12-25', true, ['2026-12-25', '2027-01-01'])[2]).toEqual(['Em pouco mais de 1 semana', '2027-01-04']);
});

test('não repete a mesma data em dois botões', () => {
  // Sexta-feira antes do Carnaval, com a clínica fechada de segunda a quarta.
  expect(pairs('2027-02-05', true, ['2027-02-08', '2027-02-09', '2027-02-10'])).toEqual([['Próximo dia útil', '2027-02-11'], ['Em 2 dias úteis', '2027-02-12']]);
});
