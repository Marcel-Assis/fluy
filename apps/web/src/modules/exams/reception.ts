import type { ReceptionExam } from '@fluy/contracts/api';
import { dueText } from './format.ts';

/** Dias que a recepção espera o tutor abrir o resultado antes de falar com ele de novo. */
export const quietDays = 2;

export type Reason = 'return' | 'ready' | 'unopened' | 'later';
/** Um tutor aparece uma vez só, mesmo com vários pets. `exams` traz o que explica por que ele está ali. */
export interface TutorTask { reason: Reason; customerId: string; tutor: string | null; phone: string; exams: ReceptionExam[]; contact: ReceptionExam['lastContact'] }
export interface ChaseTask { key: string; name: string; exams: ReceptionExam[] }

function reasonOf(exams: ReceptionExam[], today: string, now: Date): Pick<TutorTask, 'reason' | 'exams'> | null {
  const contact = exams[0]!.lastContact;
  const results = exams.filter((exam) => exam.stage === 'published' && !exam.seenAt);
  const fresh = results.filter((exam) => !exam.notifiedAt);
  const after = (moment: string | null) => !!contact && !!moment && contact.at >= moment;
  const about = exams.filter((exam) => exam.id === contact?.examId);
  // Quem não atendeu e depois abriu o resultado sozinho não precisa mais do retorno.
  const solved = contact?.kind === 'no_answer' && exams.some((exam) => exam.seenAt && exam.seenAt > contact.at);
  if (contact?.followUpOn && !solved) {
    const relevant = results.length ? results : about.length ? about : exams;
    if (contact.followUpOn <= today) return { reason: 'return', exams: relevant };
    // Um resultado que saiu depois da conversa não espera o dia combinado.
    if (fresh.every((exam) => after(exam.publishedAt))) return { reason: 'later', exams: relevant };
  }
  if (fresh.length) return { reason: 'ready', exams: fresh };
  const limit = new Date(now.getTime() - quietDays * 86_400_000).toISOString();
  // Se alguém já falou com o tutor sobre este resultado, não é preciso insistir.
  const unopened = results.filter((exam) => exam.notifiedAt! <= limit && !(after(exam.notifiedAt) && (contact!.kind === 'spoke' || contact!.at > limit)));
  return unopened.length ? { reason: 'unopened', exams: unopened } : null;
}

/** O que a recepção tem para resolver agora, por tutor e por quem deve resultado. */
export function receptionTasks(exams: ReceptionExam[], today: string, now: Date): { tutors: TutorTask[]; chases: ChaseTask[] } {
  const customers = new Map<string, ReceptionExam[]>(), responsible = new Map<string, ReceptionExam[]>();
  const add = (map: Map<string, ReceptionExam[]>, key: string, exam: ReceptionExam) => { map.set(key, [...(map.get(key) ?? []), exam]); };
  for (const exam of exams) {
    add(customers, exam.customerId, exam);
    if (exam.stage === 'processing' && exam.dueOn && exam.dueOn < today) add(responsible, exam.responsibleKey, exam);
  }
  const tutors = [...customers].flatMap(([customerId, own]) => {
    const task = reasonOf(own, today, now);
    return task ? [{ ...task, customerId, tutor: own[0]!.tutor, phone: own[0]!.phone, contact: own[0]!.lastContact }] : [];
  });
  // Quem espera há mais tempo vem primeiro.
  const since = (task: TutorTask) => (task.reason === 'later' || task.reason === 'return' ? task.contact!.followUpOn! : task.exams.map((exam) => exam.publishedAt!).sort()[0]!);
  return {
    tutors: tutors.sort((a, b) => since(a).localeCompare(since(b))),
    chases: [...responsible].map(([key, late]) => ({ key, name: late[0]!.responsible, exams: late })).sort((a, b) => b.exams.length - a.exams.length || a.name.localeCompare(b.name)),
  };
}

/** Mensagem interna, para o médico ou o laboratório. Não leva nome nem celular do tutor. */
export const chaseMessage = (organization: string, exams: ReceptionExam[], today: string) =>
  `Olá! Aqui é da recepção da ${organization}. ${exams.length === 1 ? 'Este resultado está atrasado' : `Estes ${exams.length} resultados estão atrasados`}:\n\n${exams.map((exam) => `• ${exam.pet}, ${exam.type}: ${dueText(exam.dueOn!, today).toLowerCase()}`).join('\n')}\n\nConsegue enviar hoje? Se precisar de mais prazo, me diga a nova data para avisarmos ${exams.length === 1 ? 'o tutor' : 'os tutores'}.`;
