import type { ExamContact, Organization } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { PhoneMissed, UserRoundCheck, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api.ts';
import { Check, EditDialog } from '../../EditDialog.tsx';
import { useFields } from '../../fields.tsx';
import { longDate, nextDay } from './format.ts';

type Kind = Extract<ExamContact['kind'], 'spoke' | 'no_answer'>;
export interface Conversation { examId: string; tutor: string | null; phone: string }

const choices: [Kind, string, LucideIcon][] = [['spoke', 'Falei com o tutor', UserRoundCheck], ['no_answer', 'Não consegui falar', PhoneMissed]];

/** Anota uma conversa que aconteceu fora do Fluy, por telefone, no balcão ou no WhatsApp. */
export function ContactDialog({ organization, today, conversation, onSignedOut, onClose, onDone }: {
  organization: Organization; today: string; conversation: Conversation; onSignedOut: () => void; onClose: () => void; onDone: (message: string) => void;
}) {
  const [kind, setKind] = useState<Kind>();
  const [note, setNote] = useState('');
  const [again, setAgain] = useState(false);
  const [day, setDay] = useState(nextDay(today));
  // Nada vem marcado: salvar sem escolher registraria uma conversa que não houve.
  const fields = useFields({ kind: !kind && 'Escolha se você falou com o tutor ou não conseguiu.' });
  // Quem não conseguiu falar quase sempre precisa tentar de novo.
  const choose = (next: Kind) => { setKind(next); setAgain(next === 'no_answer'); };
  return (
    <EditDialog title="Anotar contato" onSignedOut={onSignedOut} onClose={onClose} changed={!!kind} fields={fields}
      onSaved={() => onDone(again ? `Contato anotado. O retorno aparece aqui ${day === today ? 'hoje' : `em ${longDate(day)}`}.` : 'Contato anotado.')}
      save={() => api('POST', '/api/exams/contacts', { exam: conversation.examId, kind, note: note.trim() || null, followUpOn: again ? day : null }, organization.id)}>
      <div className="who">{conversation.tutor && <span>{conversation.tutor}</span>}<strong>{formatPhone(conversation.phone)}</strong></div>
      <fieldset {...fields.mark('kind')}><legend>Como foi</legend>
        <div className="chips">
          {choices.map(([item, title, Icon]) => (
            <button key={item} type="button" aria-pressed={kind === item} onClick={() => choose(item)}><Icon />{title}</button>
          ))}
        </div>
        {fields.note('kind')}
      </fieldset>
      <label>Anotação (opcional)<textarea rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <Check checked={again} onChange={setAgain}>Falar de novo outro dia</Check>
      {again && <label>Quando<input type="date" required min={today} value={day} onChange={(event) => setDay(event.target.value)} /></label>}
    </EditDialog>
  );
}
