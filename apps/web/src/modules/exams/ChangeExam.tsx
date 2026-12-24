import type { ExamCommand, Organization, Panel, PanelExam } from '@fluy/contracts/api';
import { CalendarCheck, CalendarDays, CircleX, Pencil, StickyNote, UserRound, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../../api.ts';
import { EditDialog } from '../../EditDialog.tsx';
import { useFields } from '../../fields.tsx';
import { ExamHistory } from './ExamHistory.tsx';
import { byCategory } from './categories.ts';
import { deadlineChoices } from './deadlines.ts';
import { longDate, shortDate, weekday } from './format.ts';
import type { Next } from './ExamsHome.tsx';

export type Change = ExamCommand['kind'];
interface Props {
  organization: Organization; panel: Panel; exam: PanelExam; start: Change;
  onSignedOut: () => void; onClose: () => void; onDone: (message: string, next?: Next) => void;
}

const actions: Record<Change, [string, LucideIcon]> = {
  perform: ['Já foi feito', CalendarCheck], schedule: ['Data marcada', CalendarDays], reschedule: ['Prazo', CalendarDays],
  assign: ['Responsável', UserRound], note: ['Anotação', StickyNote], correct: ['Corrigir', Pencil], cancel: ['Cancelar exame', CircleX],
};

/** Tudo o que pode mudar em um exame que ainda não tem resultado enviado, ou que ainda espera o laudo. */
export function ChangeExam({ organization, panel, exam, start, onSignedOut, onClose, onDone }: Props) {
  const waiting = exam.stage === 'requested';
  const [kind, setKind] = useState(start);
  const [date, setDate] = useState(() => dateFor(start));
  const [responsible, setResponsible] = useState(exam.responsibleKey);
  const [pet, setPet] = useState(exam.pet);
  const [typeId, setTypeId] = useState(exam.typeId);
  const [note, setNote] = useState(exam.note ?? '');
  const [reason, setReason] = useState('');
  const [otherDate, setOtherDate] = useState(false);
  const version = useRef(exam.version);
  const fields = useFields({ deadline: kind === 'reschedule' && !date && 'Escolha o novo prazo.' });

  function dateFor(change: Change): string {
    if (change === 'perform') return exam.scheduledOn && exam.scheduledOn < panel.today ? exam.scheduledOn : panel.today;
    if (change === 'schedule') return exam.scheduledOn && exam.scheduledOn >= panel.today ? exam.scheduledOn : panel.today;
    if (change === 'correct') return exam.performedOn ?? '';
    // O prazo começa sem escolha, para ninguém salvar uma data sem querer.
    return '';
  }
  function choose(next: Change) {
    setKind(next);
    setDate(dateFor(next));
    setOtherDate(false);
  }
  const people: [string, string][] = [...panel.professionals.map((item) => [`professional:${item.id}`, item.name] as [string, string]), ...panel.laboratories.map((item) => [`laboratory:${item.id}`, item.name] as [string, string])];
  // Quem foi desativado continua aparecendo como o responsável atual.
  if (!people.some(([key]) => key === exam.responsibleKey)) people.unshift([exam.responsibleKey, exam.responsible]);
  const types = panel.types.some((type) => type.id === exam.typeId) ? panel.types : [{ id: exam.typeId, name: exam.type, category: 'other' as const }, ...panel.types];

  // Tipo desativado não vem na lista: vale contar dias úteis, o padrão do cadastro.
  const deadlines = deadlineChoices(panel.today, panel.types.find((type) => type.id === exam.typeId)?.businessDays ?? true, panel.holidays);

  function command(): ExamCommand {
    if (kind === 'assign') {
      const [owner, id] = responsible.split(':') as [string, string];
      return owner === 'professional' ? { kind, professional_id: id, note } : { kind, laboratory_id: id, note };
    }
    if (kind === 'reschedule') return { kind, date, note };
    if (kind === 'note') return { kind, note };
    if (kind === 'correct') return { kind, reason: reason.trim(), pet: pet.trim(), type_id: typeId, ...(!waiting && { date }) };
    return kind === 'cancel' ? { kind, reason: reason.trim() } : { kind, date };
  }
  const messages: Record<Change, string> = {
    perform: `Exame de ${exam.pet} marcado como feito.`, schedule: `Exame de ${exam.pet} marcado para ${date && longDate(date)}.`,
    reschedule: `Novo prazo de ${exam.pet}: ${date && longDate(date)}.`, assign: `Exame de ${exam.pet} passado para ${people.find(([key]) => key === responsible)?.[1]}.`,
    note: note.trim() ? `Anotação de ${exam.pet} salva.` : `Anotação de ${exam.pet} apagada.`,
    correct: `Exame de ${pet.trim()} corrigido.`, cancel: `Exame de ${exam.pet} cancelado.`,
  };
  return (
    <EditDialog title="Alterar exame" action={kind === 'cancel' ? 'Cancelar exame' : 'Salvar'} dismiss="Fechar" onSignedOut={onSignedOut} onClose={onClose} fields={fields} changed={pet !== exam.pet || typeId !== exam.typeId || (kind === 'reschedule' && !!date)}
      onSaved={() => onDone(messages[kind], kind === 'perform' ? { undo: { id: exam.id, version: version.current, pet: exam.pet } } : undefined)}
      save={async () => { version.current = (await api<{ version: number }>('POST', '/api/exams/change', { id: exam.id, version: exam.version, command: command() }, organization.id)).version; }}>
      <div className="who"><strong>{exam.pet}</strong><span>{exam.type}, com {exam.responsible}</span></div>
      <div className="chips" role="group" aria-label="O que mudar">
        {(waiting ? ['perform', 'schedule', 'assign', 'note', 'correct', 'cancel'] as const : exam.reportPending ? ['reschedule', 'assign', 'note'] as const : ['reschedule', 'assign', 'note', 'correct', 'cancel'] as const).map((item) => {
          const [title, Icon] = actions[item];
          return <button key={item} type="button" aria-pressed={kind === item} onClick={() => choose(item)}><Icon />{title}</button>;
        })}
      </div>
      {kind === 'perform' && <label>Quando foi feito<input type="date" required max={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
      {kind === 'schedule' && <label>Nova data marcada<input type="date" required min={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
      {kind === 'reschedule' && <>
        <fieldset className="deadline" {...fields.mark('deadline')}><legend>Novo prazo do resultado</legend>
          {exam.dueOn && <p className="hint">Prazo atual: {longDate(exam.dueOn)}</p>}
          <div className="chips">
            {deadlines.map((item) => (
              <button key={item.date} type="button" aria-pressed={!otherDate && date === item.date} onClick={() => { setOtherDate(false); setDate(item.date); }}>
                <span>{item.label}<small>{weekday(item.date)}, {shortDate(item.date)}</small></span>
              </button>
            ))}
            <button type="button" aria-pressed={otherDate} onClick={() => { if (!otherDate) setDate(''); setOtherDate(true); }}><CalendarDays />Outra data</button>
          </div>
          {otherDate && <label>Escolha a data<input type="date" autoFocus min={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
          {fields.note('deadline')}
        </fieldset>
        <p className="hint" aria-live="polite">{date ? <>O tutor vai ver a previsão: <strong>{longDate(date)}</strong>.</> : 'O tutor vê a nova data como previsão na página dele.'}</p>
      </>}
      {kind === 'assign' && <label>Quem vai enviar o resultado
        <select value={responsible} onChange={(event) => setResponsible(event.target.value)}>{people.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
      </label>}
      {(kind === 'reschedule' || kind === 'assign' || kind === 'note') && <label>Anotação para a equipe{kind !== 'note' && ' (opcional)'}
        <input maxLength={240} autoComplete="off" placeholder="Ex.: laboratório pediu nova coleta" value={note} onChange={(event) => setNote(event.target.value)} />
        <span className="hint">Aparece na lista de exames. O tutor não vê.</span>
      </label>}
      {kind === 'correct' && <>
        <label>Nome do pet<input required maxLength={80} autoComplete="off" value={pet} onChange={(event) => setPet(event.target.value)} /></label>
        <label>Tipo de exame<select value={typeId} onChange={(event) => setTypeId(event.target.value)}>{byCategory(types).map((group) => <optgroup key={group.id} label={group.name}>{group.items.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</optgroup>)}</select></label>
        {!waiting && <label>Data do exame<input type="date" required max={panel.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>}
        <p className="hint">Mudar o tipo ou a data recalcula o prazo. Para corrigir o número, toque no nome do tutor na lista.</p>
      </>}
      {kind === 'cancel' && <p className="hint">O exame sai da lista e da página do tutor.</p>}
      {(kind === 'correct' || kind === 'cancel') && <label>Motivo<input required maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
      <ExamHistory organization={organization} exam={exam} onSignedOut={onSignedOut} />
    </EditDialog>
  );
}
