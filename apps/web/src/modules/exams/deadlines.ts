import { dueDate } from '@fluy/contracts/exams';

export interface DeadlineChoice { label: string; date: string }

/** Prazos de um toque. Em tipos que contam dias úteis, nenhum cai em dia sem expediente, e o nome do botão acompanha a data. */
export function deadlineChoices(today: string, businessDays: boolean, holidays: readonly string[]): DeadlineChoice[] {
  const after = (days: number) => dueDate(today, { days, businessDays: false, holidays });
  const working = (days: number) => dueDate(today, { days, businessDays, holidays });
  // Uma semana cai no mesmo dia da semana; sem expediente, vale o próximo dia útil.
  const week = businessDays ? dueDate(after(6), { days: 1, businessDays, holidays }) : after(7);
  const choices = [
    { label: working(1) === after(1) ? 'Amanhã' : 'Próximo dia útil', date: working(1) },
    { label: working(2) === after(2) ? 'Em 2 dias' : 'Em 2 dias úteis', date: working(2) },
    { label: week === after(7) ? 'Em 1 semana' : 'Em pouco mais de 1 semana', date: week },
  ];
  // Em feriados longos, duas opções podem dar no mesmo dia: fica a primeira.
  return choices.filter(({ date }, index) => choices.findIndex((other) => other.date === date) === index);
}
