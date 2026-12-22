import type { PanelExam } from '@fluy/contracts/api';

const noon = (date: string) => new Date(`${date}T12:00:00Z`);
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
export const longDate = (date: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(noon(date));
export const mediumDate = (date: string) => new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(noon(date));
export const weekday = (date: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(noon(date));
export const greeting = (person: string, today: string) => `${person}, ${longDate(today)}`;

/** Situação de um exame que ainda não foi feito. */
export function scheduleText(scheduledOn: string | null, today: string): string {
  if (!scheduledOn) return 'Sem data marcada';
  if (scheduledOn < today) return 'Já foi feito?';
  return scheduledOn === today ? 'Marcado para hoje' : `Marcado para ${shortDate(scheduledOn)}`;
}

export function dueText(dueOn: string, today: string): string {
  const days = Math.round((noon(dueOn).getTime() - noon(today).getTime()) / 86_400_000);
  if (days === 0) return 'Vence hoje';
  if (days === 1) return 'Vence amanhã';
  if (days > 1) return `Faltam ${days} dias`;
  return days === -1 ? 'Atrasado há 1 dia' : `Atrasado há ${-days} dias`;
}

/** Busca por nome sem acento ou por parte do celular. */
export function matches(exam: Pick<PanelExam, 'pet' | 'tutor' | 'phone' | 'type'>, search: string): boolean {
  const term = plain(search.trim());
  const digits = term.replace(/\D/g, '');
  return plain(`${exam.pet} ${exam.tutor ?? ''} ${exam.type}`).includes(term)
    || (digits.length >= 3 && !/[a-z]/.test(term) && exam.phone.includes(digits));
}
