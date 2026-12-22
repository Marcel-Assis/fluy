import type { PortalEntry } from '@fluy/contracts/api';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, messageOf } from '../api.ts';
import { applyBrand } from '../brand.ts';
import { PortalExams } from '../modules/exams/PortalExams.tsx';

/** Entrada pelo link: confirma o nome de um pet uma vez e mostra os exames. */
export function Portal() {
  const [code, setCode] = useState(() => location.hash.slice(1));
  const [entry, setEntry] = useState<PortalEntry>();
  const [inside, setInside] = useState(!code);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Acompanhamento de exames';
    // Outro link aberto na mesma aba.
    const changed = () => { setCode(location.hash.slice(1)); setEntry(undefined); setInside(!location.hash.slice(1)); setError(''); };
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    if (!code) return;
    let current = true;
    api<PortalEntry>('POST', '/api/portal/open', { code }).then((found) => {
      if (!current) return;
      applyBrand(found.brand_color);
      setEntry(found);
      setInside(found.confirmed);
    }, (failure) => { if (current) setError(messageOf(failure)); });
    return () => { current = false; };
  }, [code]);
  const signedOut = useCallback(() => {
    setInside(false);
    setEntry(undefined);
    setError('Abra de novo o link que a clínica enviou. Se não funcionar, peça um novo.');
  }, []);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError('Informe o nome do pet.');
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/portal/confirm', { code, name });
      setInside(true);
    } catch (failure) {
      setError(messageOf(failure));
    }
    setBusy(false);
  }

  if (inside) return <PortalExams onSignedOut={signedOut} />;
  if (!entry) return <main className="sign-in">{error ? <p className="error" role="alert">{error}</p> : <p>Carregando</p>}</main>;
  return (
    <main className="sign-in">
      <p>{entry.organization}</p>
      <h1>Acompanhe os exames do seu pet</h1>
      <form onSubmit={confirm} noValidate>
        <label>Nome do pet<input value={name} maxLength={80} autoComplete="off" onChange={(event) => setName(event.target.value)} /></label>
        <p className="hint">Se você tem mais de um, escreva o nome de qualquer um deles.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary large" disabled={busy}>{busy ? 'Entrando' : 'Ver exames'}</button>
      </form>
    </main>
  );
}
