import type { Session } from '@fluy/contracts/api';
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Dialog } from '../Dialog.tsx';
import { PasswordForm } from './PasswordForm.tsx';

const change = (password: string, current?: string) => api('POST', '/api/password/change', { password, current });

/** Primeiro acesso, ou senha trocada pela administração: a pessoa cria a própria senha antes de ver qualquer exame. */
export function FirstPassword({ session, onDone, onSignOut, onSignedOut }: { session: Session; onDone: () => void; onSignOut: () => void; onSignedOut: () => void }) {
  return (
    <main className="sign-in">
      <span className="logo">fluy</span>
      <h1>Crie a sua senha</h1>
      <p>A senha que você usou é provisória. Escolha uma que só você saiba. Seu usuário continua <strong>{session.login}</strong>.</p>
      <PasswordForm action="Salvar e continuar" onSignedOut={onSignedOut} save={async (password) => { await change(password); onDone(); }} />
      <button className="link" onClick={onSignOut}><LogOut />Sair</button>
    </main>
  );
}

/** Conta de quem está usando: com que usuário entra e troca da própria senha. */
export function Account({ session, person, onClose, onSignedOut }: { session: Session; person: string; onClose: () => void; onSignedOut: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <Dialog title="Sua conta" dismiss="Fechar" onClose={onClose}>
      <p className="who"><strong>{person}</strong><span>Entra com {session.login}</span></p>
      {done ? <p className="notice" role="status">Senha trocada. Os outros aparelhos precisam entrar de novo.</p> : (
        <>
          <h2>Trocar a senha</h2>
          <PasswordForm askCurrent action="Trocar senha" onSignedOut={onSignedOut} save={async (password, current) => { await change(password, current); setDone(true); }} />
        </>
      )}
    </Dialog>
  );
}
