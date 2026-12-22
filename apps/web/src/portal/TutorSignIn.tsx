import type { PortalEntry } from '@fluy/contracts/api';
import { normalizePhone } from '@fluy/contracts/phone';
import { LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';

/** Entrada do tutor sem o link: WhatsApp e o código fixo que vai em toda mensagem da clínica. */
export function TutorSignIn({ onEnter }: { onEnter: (entry: PortalEntry) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const phone = normalizePhone(String(data.get('phone')));
    const code = String(data.get('code')).replace(/\D/g, '');
    if (!phone) return setError('Confira o WhatsApp: DDD e 9 números.');
    if (code.length !== 6) return setError('O código tem 6 números.');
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
    <form onSubmit={submit} noValidate>
      <label>Seu WhatsApp<input name="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 90000-0000" /></label>
      <label>Código de 6 números<input name="code" inputMode="numeric" autoComplete="off" maxLength={7} /></label>
      <p className="hint">O código está na mensagem que a clínica enviou. Se não encontrar, peça à clínica.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Ver exames'}</button>
    </form>
  );
}
