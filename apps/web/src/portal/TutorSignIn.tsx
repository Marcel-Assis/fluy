import type { PortalChoice, PortalEntry, PortalStep } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { normalizePhone } from '@fluy/contracts/phone';
import { easyPin, isPin } from '@fluy/contracts/pin';
import { ChevronRight, Info, KeyRound, LogIn, UserPlus } from 'lucide-react';
import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { useFields } from '../fields.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { Privacy } from '../Privacy.tsx';
import { signInPrivacy } from '../privacy.ts';
import { remember, remembered } from '../remember.ts';
import { readPasted } from './paste.ts';

const returning = 'tutor.returning';

/** Entrada do tutor: WhatsApp e CPF no primeiro acesso; depois, WhatsApp e senha. No lugar da senha, o código passado pela clínica também vale. */
export function TutorSignIn({ onEnter }: { onEnter: (entry: PortalEntry) => void }) {
  const [typed, setTyped] = useState('');
  // Quem já entrou neste aparelho volta direto na senha. Fica guardado só isso, sem número nem nome.
  const [first, setFirst] = useState(() => !remembered(returning));
  const [secret, setSecret] = useState('');
  const [forgot, setForgot] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pin, setPin] = useState('');
  const [choices, setChoices] = useState<PortalChoice[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = normalizePhone(typed);
  const digits = secret.replace(/\D/g, '');
  const cpf = first ? normalizeCpf(secret) : null;
  const { form, refuse, mark, note } = useFields({
    phone: !creating && !phone && 'Confira o WhatsApp: DDD e 9 números.',
    secret: !creating && (first ? !cpf && 'Confira o CPF: são 11 números.' : digits.length !== 6 && 'A senha tem 6 números.'),
    pin: creating && (!isPin(pin) ? 'A senha tem 6 números.' : easyPin(pin, phone ?? '', cpf ?? '') && 'Esta senha é fácil de adivinhar. Evite sequências e números do seu WhatsApp ou CPF.'),
  });

  function choose(next: boolean) {
    setFirst(next);
    setSecret('');
    setForgot(false);
    setError('');
  }
  // Quem copia a mensagem inteira da clínica não precisa procurar os números nela. Um CPF colado segue como está.
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text');
    const found = normalizeCpf(text) ? null : readPasted(text);
    if (!found) return;
    event.preventDefault();
    if ('code' in found) { choose(false); setSecret(found.code); }
    else location.hash = found.link;
  }

  async function enter(body: object) {
    setError('');
    setBusy(true);
    try {
      const next = await api<PortalEntry | PortalStep>('POST', '/api/portal/enter', { phone, ...body });
      if ('organization' in next) {
        remember(returning, '1');
        return onEnter(next);
      }
      if ('choices' in next) setChoices(next.choices);
      else if ('create_password' in next) setCreating(true);
      else {
        setCreating(false);
        choose(false);
        setError('Você já criou uma senha. Digite os 6 números dela.');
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
      <div className="chips entry" role="group" aria-label="Como você quer entrar">
        <button type="button" aria-pressed={first} onClick={() => choose(true)}><UserPlus />Primeiro acesso</button>
        <button type="button" aria-pressed={!first} onClick={() => choose(false)}><KeyRound />Já tenho senha</button>
      </div>
      <label>Seu WhatsApp<PhoneInput {...mark('phone')} name="phone" autoComplete="tel-national" value={typed} onChange={setTyped} />{note('phone')}</label>
      {first ? (
        <label key="cpf">Seu CPF<input {...mark('secret')} name="document" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" onPaste={paste} value={secret} onChange={(event) => setSecret(formatCpf(event.target.value))} /><span className="hint">O mesmo que você informou à clínica. Em seguida, você cria a sua senha.</span>{note('secret')}</label>
      ) : (
        <label key="password">Sua senha<input {...mark('secret')} name="password" inputMode="numeric" autoComplete="off" maxLength={6} onPaste={paste} value={secret} onChange={(event) => setSecret(event.target.value.replace(/\D/g, ''))} /><span className="hint">Os 6 números que você criou. Se a clínica passou um código, use o código.</span>{note('secret')}</label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Ver exames'}</button>
      <button type="button" className="link" aria-expanded={forgot} onClick={() => setForgot(!forgot)}>Esqueci a senha</button>
      {forgot && <p className="notice info" role="status"><Info />Peça à clínica para liberar uma senha nova. Depois, toque em “Primeiro acesso” e entre com o seu CPF.</p>}
      <Privacy label="Como seus dados são usados" text={signInPrivacy} />
    </form>
  );
}
