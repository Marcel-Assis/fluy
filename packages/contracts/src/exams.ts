export const examStages = ['requested', 'processing', 'published', 'cancelled'] as const;
export type ExamStage = (typeof examStages)[number];

export interface DeadlineRule {
  days: number;
  businessDays: boolean;
  /** Datas AAAA-MM-DD sem expediente; só contam para prazos em dias úteis. */
  holidays: readonly string[];
}

export type Urgency = 'late' | 'today' | 'on_time' | 'waiting' | 'published' | 'cancelled';

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** O prazo conta a partir do dia seguinte à realização. */
export function dueDate(performedOn: string, rule: DeadlineRule): string {
  if (!isDate(performedOn)) throw new RangeError('Data de realização inválida.');
  if (!Number.isInteger(rule.days) || rule.days < 0 || rule.days > 365) throw new RangeError('Prazo deve ser de 0 a 365 dias.');
  const date = new Date(`${performedOn}T12:00:00Z`);
  const iso = () => date.toISOString().slice(0, 10);
  let counted = 0;
  while (counted < rule.days) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    if (!rule.businessDays || (!weekend && !rule.holidays.includes(iso()))) counted++;
  }
  return iso();
}

/** `today` é a data no fuso da empresa, não a do aparelho. */
export function urgency(exam: { stage: ExamStage; dueOn: string | null; scheduledOn?: string | null; reportPending?: boolean }, today: string): Urgency {
  // Só as imagens saíram: enquanto o laudo não vai, o prazo continua valendo.
  if (exam.stage === 'cancelled' || (exam.stage === 'published' && !exam.reportPending)) return exam.stage;
  // Exame ainda não feito: chegou o dia marcado, a equipe precisa dizer se aconteceu.
  if (!exam.dueOn) return exam.scheduledOn && exam.scheduledOn <= today ? 'today' : 'waiting';
  if (exam.dueOn < today) return 'late';
  return exam.dueOn === today ? 'today' : 'on_time';
}
