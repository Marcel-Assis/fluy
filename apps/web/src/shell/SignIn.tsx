import type { Session } from '@fluy/contracts/api';
import { LogIn, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { Check } from '../EditDialog.tsx';
import { portalPath } from '../link.ts';

/** `expired`: a sessão acabou com a tela aberta, e o que estava preenchido continua atrás desta entrada. */
export function SignIn({ onSignIn, expired = false }: { onSignIn: (session: Session) => void; expired?: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [visible, setVisible] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (forgot) {
        await api('POST', '/api/password/forgot', { email: data.get('email') });
        setSent(true);
        setBusy(false);
        return;
      }
      onSignIn(await api('POST', '/api/session', { login: data.get('email'), password: data.get('password') }));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <main className="sign-in">
      <span className="logo">fluy</span>
      <h1>{forgot ? 'Esqueci a senha' : 'Entrar'}</h1>
      {expired && !forgot && <p className="notice">Seu acesso venceu. Entre de novo para continuar.</p>}
      {sent ? <p role="status">Se houver uma conta com este e-mail, você vai receber um link para criar outra senha. Se ele não chegar, peça uma senha nova a quem administra a clínica.</p> : <form onSubmit={submit}>
        <label>{forgot ? 'E-mail' : 'Usuário ou e-mail'}<input key={String(forgot)} name="email" type={forgot ? 'email' : 'text'} autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
        {forgot && <p className="hint">Se você entra com um usuário, sem e-mail, peça uma senha nova a quem administra a clínica.</p>}
        {!forgot && <label>Senha<input name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required /></label>}
        {!forgot && <Check checked={visible} onChange={setVisible}>Mostrar a senha</Check>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{forgot ? <Mail /> : <LogIn />}{forgot ? (busy ? 'Enviando' : 'Enviar link') : busy ? 'Entrando' : 'Entrar'}</button>
      </form>}
      <button className="link" onClick={() => { setForgot(!forgot); setSent(false); setError(''); }}>{forgot ? 'Voltar para a entrada' : 'Esqueci a senha'}</button>
      {!expired && <a className="link" href={portalPath}>Sou tutor e quero ver os exames</a>}
    </main>
  );
}
