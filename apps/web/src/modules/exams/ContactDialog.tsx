import type { ExamContact, Organization } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { BellRing, MessageCircle, PhoneMissed, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api.ts';
import { Check, EditDialog } from '../../EditDialog.tsx';
import { longDate, nextDay } from './format.ts';

type Kind = Exclude<ExamContact['kind'], 'chased'>;
/** `ready`: há resultado pronto, então dá para avisar dele na própria conversa. */
export interface Conversation { examId: string; tutor: string | null; phone: string; ready: boolean }

const choices: [Kind, string, LucideIcon][] = [['notified', 'Avisei do resultado', BellRing], ['spoke', 'Falei de outro assunto', MessageCircle], ['no_answer', 'Não consegui falar', PhoneMissed]];

/** Anota uma conversa que aconteceu fora do Fluy, por telefone, no balcão ou no WhatsApp. */
export function ContactDialog({ organization, today, conversation, onSignedOut, onClose, onDone }: {
  organization: Organization; today: string; conversation: Conversation; onSignedOut: () => void; onClose: () => void; onDone: (message: string) => void;
}) {
  const [kind, setKind] = useState<Kind>(conversation.ready ? 'notified' : 'spoke');
  const [note, setNote] = useState('');
  const [again, setAgain] = useState(false);
  const [day, setDay] = useState(nextDay(today));
  // Quem não conseguiu falar quase sempre precisa tentar de novo.
  const choose = (next: Kind) => { setKind(next); setAgain(next === 'no_answer'); };
  return (
    <EditDialog title="Anotar contato" onSignedOut={onSignedOut} onClose={onClose} changed={kind === 'no_answer'}
      onSaved={() => onDone(again ? `Contato anotado. O retorno aparece aqui ${day === today ? 'hoje' : `em ${longDate(day)}`}.` : 'Contato anotado.')}
      save={() => api('POST', '/api/exams/contacts', { exam: conversation.examId, kind, note: note.trim() || null, followUpOn: again ? day : null }, organization.id)}>
      <div className="who"><strong>{conversation.tutor ?? 'Tutor sem nome'}</strong><span>{formatPhone(conversation.phone)}</span></div>
      <div className="chips" role="group" aria-label="Como foi">
        {choices.filter(([item]) => item !== 'notified' || conversation.ready).map(([item, title, Icon]) => (
          <button key={item} type="button" aria-pressed={kind === item} onClick={() => choose(item)}><Icon />{item === 'spoke' && !conversation.ready ? 'Falei com o tutor' : title}</button>
        ))}
      </div>
      <label>Anotação (opcional)<textarea rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <Check checked={again} onChange={setAgain}>Falar de novo outro dia</Check>
      {again && <label>Quando<input type="date" required min={today} value={day} onChange={(event) => setDay(event.target.value)} /></label>}
    </EditDialog>
  );
}
