import type { PortalChoice, PortalEntry } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { normalizePhone } from '@fluy/contracts/phone';
import { ChevronRight, LogIn } from 'lucide-react';
import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { useFields } from '../fields.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { readPasted } from './paste.ts';

/** Entrada do tutor: WhatsApp e CPF. O código de 6 números fica para quem não tem o CPF no cadastro. */
export function TutorSignIn({ onEnter }: { onEnter: (entry: PortalEntry) => void }) {
  const [typed, setTyped] = useState('');
  const [document, setDocument] = useState('');
  const [digits, setDigits] = useState('');
  const [withCode, setWithCode] = useState(false);
  const [choices, setChoices] = useState<PortalChoice[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = normalizePhone(typed);
  const cpf = normalizeCpf(document);
  const code = digits.replace(/\D/g, '');
  const { form, refuse, mark, note } = useFields({
    phone: !phone && 'Confira o WhatsApp: DDD e 9 números.',
    document: !withCode && !cpf && 'Confira o CPF: são 11 números.',
    code: withCode && code.length !== 6 && 'O código tem 6 números.',
  });

  // Quem copia a mensagem inteira da clínica não precisa procurar os números nela.
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const found = readPasted(event.clipboardData.getData('text'));
    if (!found) return;
    event.preventDefault();
    if ('code' in found) setDigits(found.code);
    else location.hash = found.link;
  }

  async function enter(customer?: string) {
    setError('');
    setBusy(true);
    try {
      const entry = await api<PortalEntry | { choices: PortalChoice[] }>('POST', '/api/portal/enter', { phone, ...(withCode ? { code } : { document: cpf }), ...(customer && { customer }) });
      if (!('choices' in entry)) return onEnter(entry);
      setChoices(entry.choices);
    } catch (failure) {
      setChoices(undefined);
      setError(messageOf(failure));
    }
    setBusy(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!refuse()) void enter();
  }

  if (choices) {
    return (
      <section className="others">
        <h2>Você tem exames em mais de um lugar. Qual quer ver?</h2>
        <ul>{choices.map((item) => <li key={item.id}><button disabled={busy} onClick={() => enter(item.id)}><span><strong>{item.organization}</strong>{item.units.join(', ')}</span><ChevronRight /></button></li>)}</ul>
        <button className="link" onClick={() => setChoices(undefined)}>Voltar</button>
      </section>
    );
  }
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <label>Seu WhatsApp<PhoneInput {...mark('phone')} name="phone" autoComplete="tel-national" value={typed} onChange={setTyped} />{note('phone')}</label>
      {withCode ? (
        <>
          <label>Código de 6 números<input {...mark('code')} name="code" inputMode="numeric" autoComplete="off" maxLength={7} onPaste={paste} value={digits} onChange={(event) => setDigits(event.target.value)} />{note('code')}</label>
          <p className="hint">Se a clínica enviou uma mensagem com o código, você pode copiar a mensagem inteira e colar aqui.</p>
        </>
      ) : (
        <>
          <label>Seu CPF<input {...mark('document')} name="document" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={document} onChange={(event) => setDocument(formatCpf(event.target.value))} />{note('document')}</label>
          <p className="hint">Use o WhatsApp e o CPF que você informou à clínica.</p>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Ver exames'}</button>
      <button type="button" className="link" onClick={() => { setWithCode(!withCode); setError(''); }}>{withCode ? 'Entrar com o CPF' : 'Tenho um código de 6 números'}</button>
    </form>
  );
}
