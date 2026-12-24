import type { PanelExam } from '@fluy/contracts/api';
import { urgency } from '@fluy/contracts/exams';
import { CircleAlert, CircleCheck, CircleX, ClipboardList, Hourglass, type LucideIcon } from 'lucide-react';

/** Situação de um exame em uma lista que mistura todas elas. */
export function Situation({ exam, today }: { exam: PanelExam; today: string }) {
  const kind = urgency(exam, today);
  const [label, Icon]: [string, LucideIcon] = kind === 'late' ? ['Atrasado', CircleAlert] : kind === 'published' ? ['Enviado', CircleCheck] : kind === 'cancelled' ? ['Cancelado', CircleX]
    : exam.stage === 'requested' ? ['A fazer', ClipboardList] : exam.reportPending ? ['Falta o laudo', Hourglass] : ['Em andamento', Hourglass];
  return <span className={`situation ${kind}`}><Icon />{label}</span>;
}
