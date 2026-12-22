import type { Organization } from '@fluy/contracts/api';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { Copy, CopyCheck, MessageCircle, Pencil, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { portalLink } from '../../link.ts';
import { tutorMessage, whatsappLink } from './message.ts';

export interface Contact { examId: string; phone: string; ready: boolean }

/** Mensagem pronta com o link do tutor. Quem envia é a equipe, pelo próprio WhatsApp. */
export function LinkDialog({ organization, contact, onSignedOut, onClose, onPhoneChanged }: {
  organization: Organization; contact: Contact; onSignedOut: () => void; onClose: () => void; onPhoneChanged: (contact: Contact) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let current = true;
    setMessage('');
    setCopied(false);
    api<{ code: string }>('POST', '/api/exams/link', { id: contact.examId }, organization.id).then(({ code }) => {
      if (current) setMessage(tutorMessage(organization.name, portalLink(location.origin, code), contact.ready));
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [contact, organization, onSignedOut]);

  async function correct(event: FormEvent) {
    event.preventDefault();
    const valid = normalizePhone(phone);
    if (!valid) return setError('Confira o celular: DDD e 9 números.');
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/phone', { id: contact.examId, phone: valid }, organization.id);
      setCorrecting(false);
      onPhoneChanged({ ...contact, phone: valid });
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
    setBusy(false);
  }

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
        <button type="button" className="link" onClick={() => dialog.current?.close()}><X />Fechar</button>
        <h1 id="link-title">Avisar tutor</h1>
        <div className="who"><span>Confira o número antes de enviar</span><strong>{formatPhone(contact.phone)}</strong></div>
        {error && <p className="error" role="alert">{error}</p>}
        {correcting ? (
          <form onSubmit={correct} noValidate>
            <label>WhatsApp correto<input type="tel" inputMode="tel" autoComplete="off" autoFocus placeholder="(11) 90000-0000" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <p className="hint">Os links enviados antes para este tutor param de funcionar.</p>
            <div className="buttons"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar número'}</button><button type="button" className="secondary" onClick={() => { setCorrecting(false); setError(''); }}>Voltar</button></div>
          </form>
        ) : message ? (
          <>
            <p className="message">{message}</p>
            <a className="button primary" href={whatsappLink(contact.phone, message)} target="_blank" rel="noreferrer"><MessageCircle />Abrir no WhatsApp</a>
            <button type="button" className="secondary" onClick={copy}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
            {organization.permissions.includes('core.customers') && <button type="button" className="link" onClick={() => setCorrecting(true)}><Pencil />Corrigir o número</button>}
          </>
        ) : !error && <p className="hint">Preparando o link</p>}
      </div>
    </dialog>
  );
}
