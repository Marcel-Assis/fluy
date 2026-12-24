import type { Organization } from '@fluy/contracts/api';
import { Check, Copy, CopyCheck, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { whatsappLink } from './message.ts';
import { chaseMessage, type ChaseTask } from './reception.ts';

/** Mensagem pronta para quem deve resultados. Quem envia é a recepção, pelo próprio WhatsApp. */
export function ChaseDialog({ organization, today, task, onSignedOut, onClose, onDone }: {
  organization: Organization; today: string; task: ChaseTask; onSignedOut: () => void; onClose: () => void; onDone: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const message = chaseMessage(organization.name, task.exams, today);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setOpened(true);
    } catch {
      setError('Não foi possível copiar. Selecione o texto da mensagem.');
    }
  }
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/chase', { exams: task.exams.map((exam) => exam.id) }, organization.id);
      onDone(`Cobrança a ${task.name} anotada.`);
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
  }
  return (
    <Dialog title={`Cobrar ${task.name}`} dismiss="Fechar" busy={busy} onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="message">{message}</p>
      <a className={`button ${opened ? 'secondary' : 'primary'}`} onClick={() => setOpened(true)} href={whatsappLink(task.phone, message)} target="_blank" rel="noreferrer"><MessageCircle />{task.phone ? 'Abrir a conversa no WhatsApp' : 'Escolher a conversa no WhatsApp'}</a>
      {!task.phone && task.key.startsWith('professional:') && <p className="hint">Com o WhatsApp de {task.name} no cadastro da equipe, a conversa abre direto.</p>}
      <button type="button" className="secondary" onClick={copy}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
      <button type="button" className={opened ? 'primary large' : 'secondary'} disabled={busy} onClick={confirm}><Check />{busy ? 'Salvando' : 'Já cobrei'}</button>
    </Dialog>
  );
}
