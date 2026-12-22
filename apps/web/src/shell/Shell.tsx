import type { Session } from '@fluy/contracts/api';
import { brandTheme } from '@fluy/contracts/brand';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { ExamsHome } from '../modules/exams/ExamsHome.tsx';
import { SignIn } from './SignIn.tsx';

function applyBrand(color: string | null) {
  const theme = brandTheme(color);
  const { style } = document.documentElement;
  style.setProperty('--brand', theme.brand);
  style.setProperty('--on-brand', theme.onBrand);
  style.setProperty('--strong', theme.strong);
  style.setProperty('--soft', theme.soft);
}

export function Shell() {
  const [session, setSession] = useState<Session | null>();
  const [selected, setSelected] = useState('');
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
  const signedOut = useCallback(() => setSession(null), []);

  async function signOut() {
    try {
      await api('DELETE', '/api/session');
      setSession(null);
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
  return (
    <div className="shell">
      <header className="side">
        <span className="logo">fluy</span>
        {session.organizations.length > 1 ? (
          <label className="organization">Clínica
            <select value={organization.id} onChange={(event) => setSelected(event.target.value)}>
              {session.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : <span className="organization">{organization.name}</span>}
        <button className="sign-out" onClick={signOut}>Sair</button>
      </header>
      <main>
        {error && <p className="error" role="alert">{error}</p>}
        <ExamsHome key={organization.id} organization={organization} onSignedOut={signedOut} />
      </main>
    </div>
  );
}
