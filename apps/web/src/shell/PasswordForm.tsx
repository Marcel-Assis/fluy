import { minimumPassword } from '@fluy/contracts/permissions';
import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, messageOf } from '../api.ts';
import { Check } from '../EditDialog.tsx';
import { useFields } from '../fields.tsx';

/** Senha nova, digitada duas vezes. Com `askCurrent`, pede também a atual. */
export function PasswordForm({ askCurrent = false, action, save, onSignedOut }: {
  askCurrent?: boolean; action: string; save: (password: string, current: string) => Promise<void>; onSignedOut?: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const type = visible ? 'text' : 'password';

  const { form, refuse, mark, note } = useFields({
    current: askCurrent && !current && 'Informe a senha atual.',
    password: password.length < minimumPassword && `A senha precisa ter pelo menos ${minimumPassword} caracteres.`,
    again: password !== again && 'As duas senhas precisam ser iguais.',
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (refuse()) return;
    setBusy(true);
    setError('');
    try {
      await save(password, current);
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.code === 'signed_out' && onSignedOut) return onSignedOut();
      setError(messageOf(failure));
    }
  }
  return (
    <form ref={form} onSubmit={submit} noValidate>
      {askCurrent && <label>Senha atual<input {...mark('current')} type={type} autoComplete="current-password" maxLength={256} value={current} onChange={(event) => setCurrent(event.target.value)} />{note('current')}</label>}
      <label>Senha nova<input {...mark('password')} type={type} autoComplete="new-password" maxLength={72} aria-describedby="rule" value={password} onChange={(event) => setPassword(event.target.value)} />{note('password')}</label>
      <p className="hint" id="rule">Use pelo menos {minimumPassword} caracteres.</p>
      <label>Repita a senha nova<input {...mark('again')} type={type} autoComplete="new-password" maxLength={72} value={again} onChange={(event) => setAgain(event.target.value)} />{note('again')}</label>
      <Check checked={visible} onChange={setVisible}>Mostrar o que digitei</Check>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary large" disabled={busy}><KeyRound />{busy ? 'Salvando' : action}</button>
    </form>
  );
}
