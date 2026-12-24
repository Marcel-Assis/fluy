import type { ReceptionExam } from '@fluy/contracts/api';
import { dueText } from './format.ts';

/** Um tutor que espera um retorno. `exams` traz o assunto da conversa e o que mais ele tem em aberto. */
export interface ReturnTask { customerId: string; tutor: string | null; phone: string; exams: ReceptionExam[]; contact: NonNullable<ReceptionExam['lastContact']>; day: string }
/** Sem `phone`, quem cobra escolhe a conversa no WhatsApp. */
export interface ChaseTask { key: string; name: string; phone: string | undefined; exams: ReceptionExam[] }

const isLate = (exam: ReceptionExam, today: string) => (exam.stage === 'processing' || exam.reportPending) && !!exam.dueOn && exam.dueOn < today;

/** O que a recepção tem para resolver: retornos combinados com tutores e resultados atrasados, por quem os deve. */
export function receptionTasks(exams: ReceptionExam[], today: string, phones: Record<string, string> = {}): { now: ReturnTask[]; later: ReturnTask[]; chases: ChaseTask[] } {
  const customers = new Map<string, ReceptionExam[]>(), responsible = new Map<string, ReceptionExam[]>();
  const add = (map: Map<string, ReceptionExam[]>, key: string, exam: ReceptionExam) => { map.set(key, [...(map.get(key) ?? []), exam]); };
  for (const exam of exams) {
    add(customers, exam.customerId, exam);
    if (isLate(exam, today)) add(responsible, exam.responsibleKey, exam);
  }
  const returns = [...customers].flatMap(([customerId, own]): ReturnTask[] => {
    const contact = own[0]!.lastContact;
    // Quem não atendeu e depois abriu o resultado sozinho não precisa mais do retorno.
    if (!contact?.followUpOn || (contact.kind === 'no_answer' && own.some((exam) => exam.seenAt && exam.seenAt > contact.at))) return [];
    const about = own.filter((exam) => exam.id === contact.examId || exam.stage === 'processing' || exam.reportPending);
    return [{ customerId, tutor: own[0]!.tutor, phone: own[0]!.phone, exams: about.length ? about : own, contact, day: contact.followUpOn }];
  }).sort((a, b) => a.day.localeCompare(b.day));
  return {
    now: returns.filter((task) => task.day <= today),
    later: returns.filter((task) => task.day > today),
    chases: [...responsible].map(([key, late]) => ({ key, name: late[0]!.responsible, phone: phones[key], exams: late })).sort((a, b) => b.exams.length - a.exams.length || a.name.localeCompare(b.name)),
  };
}

/** Mensagem interna, para o médico ou o laboratório. Não leva nome nem celular do tutor. */
export const chaseMessage = (organization: string, exams: ReceptionExam[], today: string) =>
  `Olá! Aqui é da recepção da ${organization}. ${exams.length === 1 ? 'Este resultado está atrasado' : `Estes ${exams.length} resultados estão atrasados`}:\n\n${exams.map((exam) => `• ${exam.pet}, ${exam.type}: ${dueText(exam.dueOn!, today).toLowerCase()}`).join('\n')}\n\nConsegue enviar hoje? Se precisar de mais prazo, mude a data em “Alterar”: o tutor vê a nova previsão na página dele.`;
