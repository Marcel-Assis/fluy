import type { PortalEntry } from '@fluy/contracts/api';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { applyBrand } from '../brand.ts';
import { PortalExams } from '../modules/exams/PortalExams.tsx';

/** Entrada pelo link: ele basta, sem login. */
export function Portal() {
  const [code, setCode] = useState(() => location.hash.slice(1));
  const [inside, setInside] = useState(!code);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Acompanhamento de exames';
    // Outro link aberto na mesma aba.
    const changed = () => { setCode(location.hash.slice(1)); setInside(!location.hash.slice(1)); setError(''); };
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    if (!code) return;
    let current = true;
    api<PortalEntry>('POST', '/api/portal/open', { code }).then((entry) => {
      if (!current) return;
      applyBrand(entry.brand_color);
      setInside(true);
    }, (failure) => { if (current) setError(messageOf(failure)); });
    return () => { current = false; };
  }, [code]);
  const signedOut = useCallback(() => {
    setInside(false);
    setError('Abra de novo o link que a clínica enviou. Se não funcionar, peça um novo.');
  }, []);

  if (inside) return <PortalExams onSignedOut={signedOut} />;
  return <main className="sign-in">{error ? <p className="error" role="alert">{error}</p> : <p>Carregando</p>}</main>;
}
