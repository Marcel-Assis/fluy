import type { Organization, TutorAccess } from '@fluy/contracts/api';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { Check, Copy, CopyCheck, MessageCircle, Pencil, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { useFields } from '../../fields.tsx';
import { PhoneInput } from '../../PhoneInput.tsx';
import { portalLink, portalPath } from '../../link.ts';
import { tutorMessage, whatsappLink } from './message.ts';

export interface Contact { examId: string; phone: string; ready: boolean }

/** Mensagem pronta com o link do tutor. Quem envia é a equipe, pelo próprio WhatsApp. */
export function LinkDialog({ organization, contact, onSignedOut, onClose, onNotified, onPhoneChanged }: {
  organization: Organization; contact: Contact; onSignedOut: () => void; onClose: () => void; onNotified: () => void; onPhoneChanged: (contact: Contact) => void;
}) {
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const [correcting, setCorrecting] = useState<'phone' | 'code'>();
  const [hasCode, setHasCode] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const canCorrect = organization.permissions.includes('core.customers');
  const [error, setError] = useState('');

  const prepare = useCallback(({ code, entry }: TutorAccess) => {
    setHasCode(!!entry);
    setMessage(tutorMessage(organization.name, portalLink(location.origin, code), contact.ready, entry ? { address: location.host + portalPath, code: entry } : undefined));
  }, [contact, organization]);

  useEffect(() => {
    let current = true;
    setMessage('');
    setError('');
    setCopied(false);
    api<TutorAccess>('POST', '/api/exams/link', { id: contact.examId }, organization.id).then((access) => {
      if (current) prepare(access);
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [contact, organization, onSignedOut, prepare]);

  const valid = normalizePhone(phone);
  const { form, refuse, mark, note } = useFields({ phone: !valid && 'Confira o celular: DDD e 9 números.' });
  async function correct(event: FormEvent) {
    event.preventDefault();
    if (refuse() || !valid) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/phone', { id: contact.examId, phone: valid }, organization.id);
      setCorrecting(undefined);
      onPhoneChanged({ ...contact, phone: valid });
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    }
    setBusy(false);
  }

  async function renew() {
    setBusy(true);
    setError('');
    try {
      prepare(await api<TutorAccess>('POST', '/api/exams/link', { id: contact.examId, renew: true }, organization.id));
      setCopied(false);
      setOpened(false);
      setCorrecting(undefined);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    }
    setBusy(false);
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/notified', { id: contact.examId }, organization.id);
      onNotified();
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setOpened(true);
    } catch {
      setError('Não foi possível copiar. Selecione o texto da mensagem.');
    }
  }

  return (
    <Dialog title="Avisar tutor" dismiss="Fechar" dirty={correcting === 'phone' && !!phone} busy={busy} onClose={onClose}>
      <div className="who"><span>Confira o número antes de enviar</span><strong>{formatPhone(contact.phone)}</strong></div>
      {error && <p className="error" role="alert">{error}</p>}
      {correcting === 'code' ? (
        <>
          <p>O tutor recebe um código novo. O código atual e os links já enviados param de funcionar, em todos os aparelhos.</p>
          <div className="buttons"><button type="button" className="primary" disabled={busy} onClick={renew}>{busy ? 'Trocando' : 'Trocar código'}</button><button type="button" className="secondary" onClick={() => { setCorrecting(undefined); setError(''); }}>Voltar</button></div>
        </>
      ) : correcting ? (
        <form ref={form} onSubmit={correct} noValidate>
          <label>WhatsApp correto<PhoneInput {...mark('phone')} autoComplete="off" autoFocus value={phone} onChange={setPhone} />{note('phone')}</label>
          <p className="hint">Os links e o código enviados antes para este tutor param de funcionar.</p>
          <div className="buttons"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar número'}</button><button type="button" className="secondary" onClick={() => { setCorrecting(undefined); setError(''); }}>Voltar</button></div>
        </form>
      ) : message ? (
        <>
          <p className="message">{message}</p>
          <a className={`button ${opened && contact.ready ? 'secondary' : 'primary'}`} onClick={() => setOpened(true)} href={whatsappLink(contact.phone, message)} target="_blank" rel="noreferrer"><MessageCircle />Abrir no WhatsApp</a>
          <button type="button" className="secondary" onClick={copy}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
          {contact.ready && <button type="button" className={opened ? 'primary large' : 'secondary'} disabled={busy} onClick={confirm}><Check />{busy ? 'Salvando' : 'Já avisei o tutor'}</button>}
          {(canCorrect || hasCode) && (
            <details>
              <summary>Mais opções</summary>
              {canCorrect && <button type="button" className="link" onClick={() => setCorrecting('phone')}><Pencil />Corrigir o número</button>}
              {hasCode && <button type="button" className="link" onClick={() => setCorrecting('code')}><RefreshCw />Trocar o código do tutor</button>}
            </details>
          )}
        </>
      ) : !error && <p className="hint">Preparando o link</p>}
    </Dialog>
  );
}
