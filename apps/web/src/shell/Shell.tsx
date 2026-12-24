import type { Session } from '@fluy/contracts/api';
import { ClipboardList, LogOut, Settings as SettingsIcon, UserRound } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { applyBrand } from '../brand.ts';
import { useBack } from '../Dialog.tsx';
import { ExamsHome } from '../modules/exams/ExamsHome.tsx';
import { beforeLeaving } from '../unsaved.tsx';
import { Account, FirstPassword } from './Account.tsx';
import { Settings, type SettingsStart } from './Settings.tsx';
import { SignIn } from './SignIn.tsx';

/** Cobre a tela inteira, inclusive outra janela aberta, sem desmontar o que está atrás. */
function Expired({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useBack(() => false);
  return (
    <dialog ref={dialog} className="expired" aria-label="Entrar de novo" onCancel={(event) => event.preventDefault()}
      onClose={(event) => { if (event.currentTarget.isConnected && !event.currentTarget.open) event.currentTarget.showModal(); }}>
      <SignIn expired onSignIn={onSignIn} />
    </dialog>
  );
}

export function Shell() {
  const [session, setSession] = useState<Session | null>();
  const [expired, setExpired] = useState(false);
  const [selected, setSelected] = useState('');
  const [configuring, setConfiguring] = useState<SettingsStart>();
  const [account, setAccount] = useState(false);
  const [error, setError] = useState('');

  // Com a tela aberta, só pede para entrar de novo; o que estava preenchido fica na memória da página.
  const signedOut = useCallback(() => { setSession((now) => now ?? null); setExpired(true); }, []);
  const load = useCallback(() => {
    setError('');
    api<Session>('GET', '/api/session').then(setSession, (failure) => {
      if (failure instanceof ApiError && failure.code === 'signed_out') signedOut();
      else setError(messageOf(failure));
    });
  }, [signedOut]);
  useEffect(load, [load]);

  const organization = session?.organizations.find((item) => item.id === selected) ?? session?.organizations[0];
  const color = organization?.brandColor ?? null;
  useEffect(() => applyBrand(color), [color]);
  function signIn(next: Session) {
    // Outra pessoa entrou: nada do que a anterior deixou aberto pode aparecer.
    if (next.user !== session?.user) {
      setSelected('');
      setConfiguring(undefined);
      setAccount(false);
    }
    setSession(next);
    setExpired(false);
  }

  async function signOut() {
    try {
      await api('DELETE', '/api/session');
      setSession(null);
      setConfiguring(undefined);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  if (session === null) return <SignIn onSignIn={signIn} />;
  if (!session) {
    return <main className="sign-in">{error ? <><p role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>}</main>;
  }
  if (session.mustChangePassword) return <FirstPassword session={session} onDone={load} onSignOut={signOut} onSignedOut={() => setSession(null)} />;
  if (!organization) {
    return <main className="sign-in"><h1>Sem acesso</h1><p>Sua conta não tem acesso a nenhuma clínica. Fale com quem administra a sua.</p><button className="primary" onClick={signOut}>Sair</button></main>;
  }
  const manages = organization.permissions.includes('core.manage');
  return (
    <div className="shell" key={session.user}>
      <header className="top">
        <span className="logo">fluy</span>
        {session.organizations.length > 1 ? (
          <label className="organization">Clínica
            <select value={organization.id} onChange={({ target: { value } }) => beforeLeaving(() => setSelected(value))}>
              {session.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : <span className="organization">{organization.name}</span>}
        {manages && (
          <nav aria-label="Principal">
            <button aria-current={configuring ? undefined : 'page'} onClick={() => beforeLeaving(() => setConfiguring(undefined))}><ClipboardList /><span>Exames</span></button>
            <button aria-current={configuring ? 'page' : undefined} onClick={() => setConfiguring((now) => now ?? 'people')}><SettingsIcon /><span>Configurações</span></button>
          </nav>
        )}
        <button className="sign-out" onClick={() => setAccount(true)}><UserRound />Conta</button>
        <button className="sign-out" onClick={() => beforeLeaving(() => void signOut())}><LogOut />Sair</button>
      </header>
      <main>
        {error && <p className="error" role="alert">{error}</p>}
        {configuring && manages
          ? <Settings key={organization.id} start={configuring} user={session.user} organizationId={organization.id} onChanged={load} onSignedOut={signedOut} />
          : <ExamsHome key={organization.id} organization={organization} onSignedOut={signedOut} onConfigure={setConfiguring} />}
      </main>
      {account && <Account session={session} person={organization.person} onClose={() => setAccount(false)} onSignedOut={signedOut} />}
      {expired && <Expired onSignIn={signIn} />}
    </div>
  );
}
