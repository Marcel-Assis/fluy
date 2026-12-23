import { minimumPassword } from '@fluy/contracts/permissions';
import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { useFields } from '../fields.tsx';

/** Aberta pelo e-mail de convite ou de senha esquecida. */
export function NewPassword() {
  const [kind, code] = location.hash.slice(1).split(':');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { form, refuse, mark, note } = useFields({
    password: password.length < minimumPassword && `A senha precisa ter pelo menos ${minimumPassword} caracteres.`,
    again: password !== again && 'As duas senhas precisam ser iguais.',
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (refuse()) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/password', { kind, code, password });
      location.replace('/');
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }
  return (
    <main className="sign-in">
      <span className="logo">fluy</span>
      <h1>{kind === 'invite' ? 'Crie sua senha' : 'Nova senha'}</h1>
      {code ? (
        <form ref={form} onSubmit={submit} noValidate>
          <label>Senha<input {...mark('password')} type="password" autoComplete="new-password" maxLength={72} aria-describedby="rule" value={password} onChange={(event) => setPassword(event.target.value)} />{note('password')}</label>
          <p className="hint" id="rule">Use pelo menos {minimumPassword} caracteres.</p>
          <label>Repita a senha<input {...mark('again')} type="password" autoComplete="new-password" maxLength={72} value={again} onChange={(event) => setAgain(event.target.value)} />{note('again')}</label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}><KeyRound />{busy ? 'Salvando' : 'Salvar e entrar'}</button>
        </form>
      ) : <p className="error" role="alert">Link incompleto. Abra de novo o link que você recebeu.</p>}
      <a href="/">Voltar para a entrada</a>
    </main>
  );
}
