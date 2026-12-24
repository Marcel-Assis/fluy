import type { ExamContact, PanelExam, Reception as ReceptionData, ReceptionExam } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { BellRing, CalendarClock, CircleAlert, NotebookPen, PhoneCall, Upload, type LucideIcon } from 'lucide-react';
import type { Conversation } from './ContactDialog.tsx';
import { dayOf, dueText, shortDate, tutorName } from './format.ts';
import { receptionTasks, type ChaseTask, type ReturnTask } from './reception.ts';

export const contactText: Record<ExamContact['kind'], string> = { notified: 'Link enviado', spoke: 'Conversa', no_answer: 'Não conseguimos falar', chased: 'Resultado cobrado' };

/** O que falta enviar: o resultado inteiro ou só o laudo. */
export const sendText = (exam: PanelExam) => (exam.reportPending ? 'Enviar laudo' : 'Enviar resultado');

const tasksOf = (data: ReceptionData, unitId: string) => receptionTasks(data.exams.filter((exam) => !unitId || exam.unitId === unitId), data.today, data.phones);

/** Dia a dia da recepção: retornos combinados com tutores e o que cobrar de quem deve resultado. */
export function Reception({ data, unitId, canPublish, onOpen, onNote, onChase, onSend }: {
  data: ReceptionData; unitId: string; canPublish: boolean;
  onOpen: (customerId: string) => void; onNote: (conversation: Conversation) => void; onChase: (task: ChaseTask) => void; onSend: (exam: ReceptionExam) => void;
}) {
  const { now, later, chases } = tasksOf(data, unitId);
  const row = ({ customerId, tutor, phone, exams, contact, day }: ReturnTask) => {
    const name = tutorName({ tutor, pet: exams[0]!.pet });
    return (
      <li key={customerId}>
        <div className="pet"><button className="name" onClick={() => onOpen(customerId)}>{name}</button><span>{formatPhone(phone)}</span></div>
        <div className="tutor">{exams.map((exam) => <span key={exam.id}><b>{exam.pet}</b>, {exam.type}</span>)}</div>
        <div className="due">
          <strong>{day < data.today ? `Era para ${shortDate(day)}` : day === data.today ? 'Falar hoje' : `Falar em ${shortDate(day)}`}</strong>
          <span>{contactText[contact.kind]} em {dayOf(contact.at)}, por {contact.by}{contact.note && `: ${contact.note}`}</span>
        </div>
        <div className="action"><button onClick={() => onNote({ examId: contact.examId, tutor, phone })} aria-label={`Anotar contato: ${name}`}><NotebookPen />Anotar contato</button></div>
      </li>
    );
  };
  const group = (title: string, Icon: LucideIcon, tasks: ReturnTask[]) => tasks.length > 0 && <section className="group desk"><h2><Icon />{title}<span>{tasks.length}</span></h2><ul>{tasks.map(row)}</ul></section>;
  if (!now.length && !later.length && !chases.length) return <div className="empty"><p>Nenhum resultado atrasado e nenhum retorno marcado. Para responder a um tutor, busque pelo nome, pet ou celular.</p></div>;
  return (
    <>
      {group('Retornos de hoje', PhoneCall, now)}
      {chases.length > 0 && (
        <section className="group desk late"><h2><CircleAlert />Cobrar resultados atrasados<span>{chases.reduce((total, task) => total + task.exams.length, 0)}</span></h2>
          {chases.map((task) => (
            <div key={task.key} className="chase">
              <div className="chase-head"><h3>{task.name}</h3><button className="secondary" onClick={() => onChase(task)} aria-label={`Cobrar ${task.name}`}><BellRing />Cobrar</button></div>
              <ul>{task.exams.map((exam) => (
                <li key={exam.id}>
                  <div className="pet"><strong>{exam.pet}</strong><span>{exam.type}</span></div>
                  <div className="tutor"><button className="name" onClick={() => onOpen(exam.customerId)}>{tutorName(exam)}</button><span>{formatPhone(exam.phone)}</span></div>
                  <div className="due"><strong>{dueText(exam.dueOn!, data.today)}</strong><span>{exam.lastChase ? `Cobrado em ${dayOf(exam.lastChase.at)}, por ${exam.lastChase.by}` : 'Ainda não cobrado'}</span></div>
                  <div className="action">
                    {canPublish && <button className="secondary" onClick={() => onSend(exam)} aria-label={`${sendText(exam)}: ${exam.type} de ${exam.pet}`}><Upload />{sendText(exam)}</button>}
                    <button className="link" onClick={() => onNote({ examId: exam.id, tutor: exam.tutor, phone: exam.phone })} aria-label={`Anotar contato: ${tutorName(exam)}`}><NotebookPen />Anotar contato</button>
                  </div>
                </li>
              ))}</ul>
            </div>
          ))}
        </section>
      )}
      {group('Próximos retornos', CalendarClock, later)}
    </>
  );
}

/** Título da visão: o que espera a recepção agora. */
export function receptionTitle(data: ReceptionData, unitId: string): string {
  const { now, chases } = tasksOf(data, unitId);
  const late = chases.reduce((total, task) => total + task.exams.length, 0);
  const parts = [now.length && (now.length === 1 ? '1 retorno' : `${now.length} retornos`), late && (late === 1 ? '1 resultado para cobrar' : `${late} resultados para cobrar`)].filter(Boolean);
  return parts.length ? parts.join(' e ') : 'Tudo em dia';
}
