import type { Session } from '@fluy/contracts/api';
import { LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';

export function SignIn({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onSignIn(await api('POST', '/api/session', { email: data.get('email'), password: data.get('password') }));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <main className="sign-in">
      <span className="logo">fluy</span>
      <h1>Entrar</h1>
      <form onSubmit={submit}>
        <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
        <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}><LogIn />{busy ? 'Entrando' : 'Entrar'}</button>
      </form>
      <p className="hint">Esqueceu a senha? Peça uma nova à administração da clínica.</p>
    </main>
  );
}
