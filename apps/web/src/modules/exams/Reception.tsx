import type { ExamContact, Reception as ReceptionData } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { BellRing, CalendarClock, CircleAlert, EyeOff, MessageCircle, NotebookPen, PhoneCall, Send, type LucideIcon } from 'lucide-react';
import type { Conversation } from './ContactDialog.tsx';
import { dayOf, dueText, shortDate } from './format.ts';
import type { Contact } from './LinkDialog.tsx';
import { receptionTasks, type ChaseTask, type Reason, type TutorTask } from './reception.ts';

const groups: [Reason, string, LucideIcon][] = [['return', 'Retornos de hoje', PhoneCall], ['ready', 'Avisar que ficou pronto', BellRing], ['unopened', 'Avisados que ainda não abriram', EyeOff], ['later', 'Próximos retornos', CalendarClock]];

export const contactText: Record<ExamContact['kind'], string> = { notified: 'Avisado do resultado', spoke: 'Conversa', no_answer: 'Não conseguimos falar', chased: 'Resultado cobrado' };

/** Dia a dia da recepção: com quem falar e o que cobrar. */
export function Reception({ data, unitId, canPublish, onOpen, onNotify, onNote, onChase }: {
  data: ReceptionData; unitId: string; canPublish: boolean;
  onOpen: (customerId: string) => void; onNotify: (contact: Contact) => void; onNote: (conversation: Conversation) => void; onChase: (task: ChaseTask) => void;
}) {
  const { tutors, chases } = receptionTasks(data.exams.filter((exam) => !unitId || exam.unitId === unitId), data.today, new Date());
  const row = (task: TutorTask) => {
    const first = task.exams[0]!, name = task.tutor ?? formatPhone(task.phone);
    const result = task.exams.find((exam) => exam.stage === 'published' && !exam.seenAt);
    const { contact } = task;
    return (
      <li key={task.customerId}>
        <div className="pet"><button className="name" onClick={() => onOpen(task.customerId)}>{name}</button>{task.tutor && <span>{formatPhone(task.phone)}</span>}</div>
        <div className="tutor">{task.exams.map((exam) => <span key={exam.id}><b>{exam.pet}</b>, {exam.type}</span>)}</div>
        <div className="due">
          <strong>{task.reason === 'later' || task.reason === 'return' ? contact!.followUpOn! < data.today ? `Era para ${shortDate(contact!.followUpOn!)}` : contact!.followUpOn === data.today ? 'Falar hoje' : `Falar em ${shortDate(contact!.followUpOn!)}`
            : task.reason === 'unopened' ? `Avisado em ${dayOf(first.notifiedAt!)}` : `Pronto em ${dayOf(first.publishedAt!)}`}</strong>
          {contact && <span>{task.reason === 'unopened' && contact.kind === 'notified' ? 'Aviso' : `${contactText[contact.kind]} em ${dayOf(contact.at)},`} por {contact.by}{contact.note && `: ${contact.note}`}</span>}
        </div>
        <div className="action">
          {result && <button onClick={() => onNotify({ examId: result.id, phone: task.phone, ready: true })} aria-label={`${result.notifiedAt ? 'Avisar de novo' : 'Avisar tutor'}: ${name}`}><MessageCircle />{result.notifiedAt ? 'Avisar de novo' : 'Avisar tutor'}</button>}
          <button className="link" onClick={() => onNote({ examId: (result ?? first).id, tutor: task.tutor, phone: task.phone, ready: !!result })} aria-label={`Anotar contato: ${name}`}><NotebookPen />Anotar contato</button>
        </div>
      </li>
    );
  };
  if (!tutors.length && !chases.length) return <div className="empty"><p>Tudo em dia: ninguém para avisar e nenhum resultado atrasado.</p></div>;
  return (
    <>
      {groups.map(([reason, title, Icon]) => {
        const tasks = tutors.filter((task) => task.reason === reason);
        return tasks.length > 0 && <section key={reason} className="group desk"><h2><Icon />{title}<span>{tasks.length}</span></h2><ul>{tasks.map(row)}</ul></section>;
      })}
      {chases.length > 0 && (
        <section className="group desk late"><h2><CircleAlert />Cobrar resultados atrasados<span>{chases.reduce((total, task) => total + task.exams.length, 0)}</span></h2>
          {chases.map((task) => (
            <div key={task.key} className="chase">
              <div className="chase-head"><h3>{task.name}</h3><button className="secondary" onClick={() => onChase(task)} aria-label={`Cobrar ${task.name}`}><Send />Cobrar</button></div>
              <ul>{task.exams.map((exam) => (
                <li key={exam.id}>
                  <div className="pet"><strong>{exam.pet}</strong><span>{exam.type}</span></div>
                  <div className="tutor"><button className="name" onClick={() => onOpen(exam.customerId)}>{exam.tutor ?? formatPhone(exam.phone)}</button></div>
                  <div className="due"><strong>{dueText(exam.dueOn!, data.today)}</strong><span>{exam.lastChase ? `Cobrado em ${dayOf(exam.lastChase.at)}, por ${exam.lastChase.by}` : 'Ainda não cobrado'}</span></div>
                  <div className="action"><button className="link" onClick={() => onNote({ examId: exam.id, tutor: exam.tutor, phone: exam.phone, ready: false })} aria-label={`Anotar contato: ${exam.tutor ?? formatPhone(exam.phone)}`}><NotebookPen />Anotar contato</button></div>
                </li>
              ))}</ul>
            </div>
          ))}
          {canPublish && <p className="muted">Se o resultado já chegou à recepção, envie por “Em andamento”.</p>}
        </section>
      )}
    </>
  );
}

/** Título da visão: quantas pessoas esperam algo da recepção agora. */
export function receptionTitle(data: ReceptionData, unitId: string): string {
  const { tutors, chases } = receptionTasks(data.exams.filter((exam) => !unitId || exam.unitId === unitId), data.today, new Date());
  const people = tutors.filter((task) => task.reason !== 'later').length;
  if (people) return people === 1 ? '1 tutor para falar hoje' : `${people} tutores para falar hoje`;
  return chases.length ? 'Nenhum tutor esperando, só cobranças' : 'Nenhum tutor esperando';
}
