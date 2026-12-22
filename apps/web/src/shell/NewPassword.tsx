import { minimumPassword } from '@fluy/contracts/permissions';
import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';

/** Aberta pelo e-mail de convite ou de senha esquecida. */
export function NewPassword() {
  const [kind, code] = location.hash.slice(1).split(':');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = data.get('password');
    if (password !== data.get('again')) return setError('As duas senhas precisam ser iguais.');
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
        <form onSubmit={submit}>
          <label>Senha<input name="password" type="password" autoComplete="new-password" required minLength={minimumPassword} maxLength={72} aria-describedby="rule" /></label>
          <p className="hint" id="rule">Use pelo menos {minimumPassword} caracteres.</p>
          <label>Repita a senha<input name="again" type="password" autoComplete="new-password" required maxLength={72} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}><KeyRound />{busy ? 'Salvando' : 'Salvar e entrar'}</button>
        </form>
      ) : <p className="error" role="alert">Link incompleto. Abra de novo o link que você recebeu.</p>}
      <a href="/">Voltar para a entrada</a>
    </main>
  );
}
