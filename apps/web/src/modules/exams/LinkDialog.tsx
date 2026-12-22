import type { Organization } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { portalLink } from '../../link.ts';
import { tutorMessage, whatsappLink } from './message.ts';

export interface Contact { examId: string; phone: string; ready: boolean }

/** Mensagem pronta com o link do tutor. Quem envia é a equipe, pelo próprio WhatsApp. */
export function LinkDialog({ organization, contact, onSignedOut, onClose }: { organization: Organization; contact: Contact; onSignedOut: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let current = true;
    api<{ code: string }>('POST', '/api/exams/link', { id: contact.examId }, organization.id).then(({ code }) => {
      if (current) setMessage(tutorMessage(organization.name, portalLink(location.origin, code), contact.ready));
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [contact, organization, onSignedOut]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar. Selecione o texto da mensagem.');
    }
  }

  return (
    <dialog ref={dialog} className="register" aria-labelledby="link-title" onClose={onClose}>
      <div className="content">
        <button type="button" className="link" onClick={() => dialog.current?.close()}>Fechar</button>
        <h1 id="link-title">Avisar tutor</h1>
        <div className="who"><span>Confira o número antes de enviar</span><strong>{formatPhone(contact.phone)}</strong></div>
        {error && <p className="error" role="alert">{error}</p>}
        {message ? (
          <>
            <p className="message">{message}</p>
            <a className="button primary" href={whatsappLink(contact.phone, message)} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>
            <button type="button" className="secondary" onClick={copy}>{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
          </>
        ) : !error && <p className="hint">Preparando o link</p>}
      </div>
    </dialog>
  );
}
