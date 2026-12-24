import { api } from '../api.ts';
import { PasswordForm } from './PasswordForm.tsx';

/** Aberta pelo e-mail de senha esquecida. */
export function NewPassword() {
  const code = location.hash.slice(1).split(':')[1];
  return (
    <main className="sign-in">
      <span className="logo">fluy</span>
      <h1>Nova senha</h1>
      {code ? <PasswordForm action="Salvar e entrar" save={async (password) => { await api('POST', '/api/password', { code, password }); location.replace('/'); }} />
        : <p className="error" role="alert">Link incompleto. Abra de novo o link que você recebeu.</p>}
      <a href="/">Voltar para a entrada</a>
    </main>
  );
}
