import type { PortalChoice, PortalEntry, PortalStep } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { normalizePhone } from '@fluy/contracts/phone';
import { easyPin, isPin } from '@fluy/contracts/pin';
import { ChevronRight, KeyRound, LogIn } from 'lucide-react';
import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { useFields } from '../fields.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { Privacy } from '../Privacy.tsx';
import { signInPrivacy } from '../privacy.ts';
import { readPasted } from './paste.ts';

/** Entrada do tutor: WhatsApp e um campo só, que recebe o CPF no primeiro acesso e depois a senha. O código passado pela clínica também vale. */
export function TutorSignIn({ onEnter }: { onEnter: (entry: PortalEntry) => void }) {
  const [typed, setTyped] = useState('');
  const [secret, setSecret] = useState('');
  const [creating, setCreating] = useState(false);
  const [pin, setPin] = useState('');
  const [choices, setChoices] = useState<PortalChoice[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = normalizePhone(typed);
  const digits = secret.replace(/\D/g, '');
  const cpf = normalizeCpf(secret);
  const { form, refuse, mark, note } = useFields({
    phone: !creating && !phone && 'Confira o WhatsApp: DDD e 9 números.',
    secret: !creating && !cpf && (digits.length > 6 ? 'Confira o CPF: são 11 números.' : digits.length < 6 && 'Informe o CPF, com 11 números, ou a senha, com 6.'),
    pin: creating && (!isPin(pin) ? 'A senha tem 6 números.' : easyPin(pin, phone ?? '', cpf ?? '') && 'Esta senha é fácil de adivinhar. Evite sequências e números do seu WhatsApp ou CPF.'),
  });

  // Quem copia a mensagem inteira da clínica não precisa procurar os números nela. Um CPF colado segue como está.
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text');
    const found = normalizeCpf(text) ? null : readPasted(text);
    if (!found) return;
    event.preventDefault();
    if ('code' in found) setSecret(found.code);
    else location.hash = found.link;
  }

  async function enter(body: object) {
    setError('');
    setBusy(true);
    try {
      const next = await api<PortalEntry | PortalStep>('POST', '/api/portal/enter', { phone, ...body });
      if ('organization' in next) return onEnter(next);
      if ('choices' in next) setChoices(next.choices);
      else if ('create_password' in next) setCreating(true);
      else {
        setCreating(false);
        setSecret('');
        setError('Você já criou uma senha. Digite os 6 números dela. Se esqueceu, peça à clínica para liberar uma nova.');
      }
    } catch (failure) {
      setChoices(undefined);
      setError(messageOf(failure));
    }
    setBusy(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!refuse()) void enter(creating ? { document: cpf, password: pin } : cpf ? { document: cpf } : { password: digits });
  }

  if (choices) {
    // Depois de criar a senha, é ela que vale para escolher.
    return (
      <section className="others">
        <h2>Você tem exames em mais de um lugar. Qual quer ver?</h2>
        <ul>{choices.map((item) => <li key={item.id}><button disabled={busy} onClick={() => enter({ password: creating ? pin : digits, customer: item.id })}><span><strong>{item.organization}</strong>{item.units.join(', ')}</span><ChevronRight /></button></li>)}</ul>
        <button className="link" onClick={() => { setChoices(undefined); setCreating(false); setSecret(''); }}>Voltar</button>
      </section>
    );
  }
  if (creating) {
    return (
      <form key="create" ref={form} onSubmit={submit} noValidate>
        <h2>Crie a sua senha</h2>
        <p>Da próxima vez, você entra com o WhatsApp e esta senha. A clínica não consegue vê-la.</p>
        <label>Senha de 6 números<input {...mark('pin')} name="new-password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))} />{note('pin')}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}><KeyRound />{busy ? 'Entrando' : 'Criar senha e ver exames'}</button>
        <button type="button" className="link" onClick={() => { setCreating(false); setPin(''); setError(''); }}>Voltar</button>
      </form>
    );
  }
  return (
    <form key="enter" ref={form} onSubmit={submit} noValidate>
      <label>Seu WhatsApp<PhoneInput {...mark('phone')} name="phone" autoComplete="tel-national" value={typed} onChange={setTyped} />{note('phone')}</label>
      <label>CPF ou senha<input {...mark('secret')} name="secret" inputMode="numeric" autoComplete="off" onPaste={paste} value={secret} onChange={(event) => { const next = event.target.value.replace(/\D/g, ''); setSecret(next.length > 6 ? formatCpf(next) : next); }} />{note('secret')}</label>
      <p className="hint">No primeiro acesso, use o CPF que você informou à clínica. Depois, a senha de 6 números que você criou.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Ver exames'}</button>
      <Privacy label="Como seus dados são usados" text={signInPrivacy} />
    </form>
  );
}
