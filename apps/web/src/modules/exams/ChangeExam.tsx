import type { ExamCommand, Organization, Panel, PanelExam } from '@fluy/contracts/api';
import { CalendarCheck, CalendarDays, CircleX, Pencil, UserRound, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../../api.ts';
import { EditDialog } from '../../EditDialog.tsx';
import { longDate } from './format.ts';
import type { Next } from './ExamsHome.tsx';

export type Change = ExamCommand['kind'];
interface Props {
  organization: Organization; panel: Panel; exam: PanelExam; start: Change;
  onSignedOut: () => void; onClose: () => void; onDone: (message: string, next?: Next) => void;
}

const actions: Record<Change, [string, LucideIcon]> = {
  perform: ['Já foi feito', CalendarCheck], schedule: ['Data marcada', CalendarDays], reschedule: ['Previsão', CalendarDays],
  assign: ['Responsável', UserRound], correct: ['Corrigir', Pencil], cancel: ['Cancelar exame', CircleX],
};

/** Tudo o que pode mudar em um exame que ainda não tem resultado publicado. */
export function ChangeExam({ organization, panel, exam, start, onSignedOut, onClose, onDone }: Props) {
  const waiting = exam.stage === 'requested';
  const [kind, setKind] = useState(start);
  const [date, setDate] = useState(() => dateFor(start));
  const [responsible, setResponsible] = useState(exam.responsibleKey);
  const [pet, setPet] = useState(exam.pet);
  const [typeId, setTypeId] = useState(exam.typeId);
  const [reason, setReason] = useState('');
  const version = useRef(exam.version);

  function dateFor(change: Change): string {
    if (change === 'perform') return exam.scheduledOn && exam.scheduledOn < panel.today ? exam.scheduledOn : panel.today;
    if (change === 'schedule') return exam.scheduledOn && exam.scheduledOn >= panel.today ? exam.scheduledOn : panel.today;
    if (change === 'correct') return exam.performedOn ?? '';
    // Previsão vencida não serve de ponto de partida.
    return exam.dueOn && exam.dueOn >= panel.today ? exam.dueOn : '';
  }
  function choose(next: Change) {
    setKind(next);
    setDate(dateFor(next));
  }
  const people: [string, string][] = [...panel.professionals.map((item) => [`professional:${item.id}`, item.name] as [string, string]), ...panel.laboratories.map((item) => [`laboratory:${item.id}`, item.name] as [string, string])];
  // Quem foi desativado continua aparecendo como o responsável atual.
  if (!people.some(([key]) => key === exam.responsibleKey)) people.unshift([exam.responsibleKey, exam.responsible]);
  const types = panel.types.some((type) => type.id === exam.typeId) ? panel.types : [{ id: exam.typeId, name: exam.type }, ...panel.types];

  function command(): ExamCommand {
    if (kind === 'assign') {
      const [owner, id] = responsible.split(':') as [string, string];
      return owner === 'professional' ? { kind, professional_id: id } : { kind, laboratory_id: id };
    }
    if (kind === 'correct') return { kind, reason: reason.trim(), pet: pet.trim(), type_id: typeId, ...(!waiting && { date }) };
    return kind === 'cancel' ? { kind, reason: reason.trim() } : { kind, date };
  }
  const messages: Record<Change, string> = {
    perform: `Exame de ${exam.pet} marcado como feito.`, schedule: `Exame de ${exam.pet} marcado para ${date && longDate(date)}.`,
    reschedule: `Nova previsão de ${exam.pet}: ${date && longDate(date)}.`, assign: `Exame de ${exam.pet} passado para ${people.find(([key]) => key === responsible)?.[1]}.`,
    correct: `Exame de ${pet.trim()} corrigido.`, cancel: `Exame de ${exam.pet} cancelado.`,
  };
  return (
    <EditDialog title="Alterar exame" action={kind === 'cancel' ? 'Cancelar exame' : 'Salvar'} dismiss="Fechar" onSignedOut={onSignedOut} onClose={onClose} changed={pet !== exam.pet || typeId !== exam.typeId}
      onSaved={() => onDone(messages[kind], kind === 'perform' ? { undo: { id: exam.id, version: version.current, pet: exam.pet } } : kind === 'reschedule' || kind === 'schedule' ? { contact: { examId: exam.id, phone: exam.phone, ready: false } } : undefined)}
      save={async () => { version.current = (await api<{ version: number }>('POST', '/api/exams/change', { id: exam.id, version: exam.version, command: command() }, organization.id)).version; }}>
      <div className="who"><strong>{exam.pet}</strong><span>{exam.type}, com {exam.responsible}</span></div>
      <div className="chips" role="group" aria-label="O que mudar">
        {(waiting ? ['perform', 'schedule', 'assign', 'correct', 'cancel'] as const : ['reschedule', 'assign', 'correct', 'cancel'] as const).map((item) => {
          const [title, Icon] = actions[item];
          return <button key={item} type="button" aria-pressed={kind === item} onClick={() => choose(item)}><Icon />{title}</button>;
        })}
      </div>
      {kind === 'perform' && <label>Quando foi feito<input type="date" required max={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
      {kind === 'schedule' && <label>Nova data marcada<input type="date" required min={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
      {kind === 'reschedule' && <>
        <label>Nova previsão do resultado<input type="date" required min={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <p className="hint">O tutor vê a nova data na página dele.</p>
      </>}
      {kind === 'assign' && <label>Quem vai enviar o resultado
        <select value={responsible} onChange={(event) => setResponsible(event.target.value)}>{people.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
      </label>}
      {kind === 'correct' && <>
        <label>Nome do pet<input required maxLength={80} autoComplete="off" value={pet} onChange={(event) => setPet(event.target.value)} /></label>
        <label>Tipo de exame<select value={typeId} onChange={(event) => setTypeId(event.target.value)}>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
        {!waiting && <label>Data do exame<input type="date" required max={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
        <p className="hint">Mudar o tipo ou a data recalcula a previsão. O número do tutor se corrige em “Avisar tutor”.</p>
      </>}
      {kind === 'cancel' && <p className="hint">O exame sai da lista e da página do tutor.</p>}
      {(kind === 'correct' || kind === 'cancel') && <label>Motivo<input required maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
    </EditDialog>
  );
}
