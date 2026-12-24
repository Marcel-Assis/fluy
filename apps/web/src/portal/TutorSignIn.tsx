import type { PortalEntry } from '@fluy/contracts/api';
import { normalizePhone } from '@fluy/contracts/phone';
import { LogIn } from 'lucide-react';
import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { useFields } from '../fields.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { readPasted } from './paste.ts';

/** Entrada do tutor sem o link: WhatsApp e o código fixo que vai em toda mensagem da clínica. */
export function TutorSignIn({ onEnter }: { onEnter: (entry: PortalEntry) => void }) {
  const [typed, setTyped] = useState('');
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = normalizePhone(typed);
  const code = digits.replace(/\D/g, '');
  const { form, refuse, mark, note } = useFields({
    phone: !phone && 'Confira o WhatsApp: DDD e 9 números.',
    code: code.length !== 6 && 'O código tem 6 números.',
  });

  // Quem copia a mensagem inteira da clínica não precisa procurar os números nela.
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const found = readPasted(event.clipboardData.getData('text'));
    if (!found) return;
    event.preventDefault();
    if ('code' in found) setDigits(found.code);
    else location.hash = found.link;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (refuse()) return;
    setBusy(true);
    setError('');
    try {
      onEnter(await api<PortalEntry>('POST', '/api/portal/enter', { phone, code }));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <label>Seu WhatsApp<PhoneInput {...mark('phone')} name="phone" autoComplete="tel-national" value={typed} onChange={setTyped} />{note('phone')}</label>
      <label>Código de 6 números<input {...mark('code')} name="code" inputMode="numeric" autoComplete="off" maxLength={7} onPaste={paste} value={digits} onChange={(event) => setDigits(event.target.value)} />{note('code')}</label>
      <p className="hint">O código está na mensagem que a clínica enviou. Você pode copiar a mensagem inteira e colar aqui. Se não encontrar, peça à clínica pelo WhatsApp.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Ver exames'}</button>
    </form>
  );
}
