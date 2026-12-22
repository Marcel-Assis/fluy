import type { Session } from '@fluy/contracts/api';
import { ClipboardList, LogOut, Settings as SettingsIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { applyBrand } from '../brand.ts';
import { ExamsHome } from '../modules/exams/ExamsHome.tsx';
import { Settings } from './Settings.tsx';
import { SignIn } from './SignIn.tsx';

export function Shell() {
  const [session, setSession] = useState<Session | null>();
  const [selected, setSelected] = useState('');
  const [configuring, setConfiguring] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    api<Session>('GET', '/api/session').then(setSession, (failure) => {
      if (failure instanceof ApiError && failure.code === 'signed_out') setSession(null);
      else setError(messageOf(failure));
    });
  }, []);
  useEffect(load, [load]);

  const organization = session?.organizations.find((item) => item.id === selected) ?? session?.organizations[0];
  const color = organization?.brandColor ?? null;
  useEffect(() => applyBrand(color), [color]);
  const signedOut = useCallback(() => { setSession(null); setConfiguring(false); }, []);

  async function signOut() {
    try {
      await api('DELETE', '/api/session');
      signedOut();
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  if (session === null) return <SignIn onSignIn={setSession} />;
  if (!session) {
    return <main className="sign-in">{error ? <><p role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>}</main>;
  }
  if (!organization) {
    return <main className="sign-in"><h1>Sem acesso</h1><p>Sua conta ainda não foi ligada a uma clínica.</p><button className="primary" onClick={signOut}>Sair</button></main>;
  }
  const manages = organization.permissions.includes('core.manage');
  return (
    <div className="shell">
      <header className="top">
        <span className="logo">fluy</span>
        {session.organizations.length > 1 ? (
          <label className="organization">Clínica
            <select value={organization.id} onChange={(event) => setSelected(event.target.value)}>
              {session.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : <span className="organization">{organization.name}</span>}
        {manages && (
          <nav aria-label="Principal">
            <button aria-current={configuring ? undefined : 'page'} onClick={() => setConfiguring(false)}><ClipboardList /><span>Exames</span></button>
            <button aria-current={configuring ? 'page' : undefined} onClick={() => setConfiguring(true)}><SettingsIcon /><span>Configurações</span></button>
          </nav>
        )}
        <button className="sign-out" onClick={signOut}><LogOut />Sair</button>
      </header>
      <main>
        {error && <p className="error" role="alert">{error}</p>}
        {configuring && manages
          ? <Settings key={organization.id} organizationId={organization.id} onChanged={load} onSignedOut={signedOut} />
          : <ExamsHome key={organization.id} organization={organization} onSignedOut={signedOut} />}
      </main>
    </div>
  );
}
