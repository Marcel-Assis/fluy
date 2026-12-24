import type { PortalContacts, PortalEntry } from '@fluy/contracts/api';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { applyBrand } from '../brand.ts';
import { ClinicContact, lastClinic, PortalExams } from '../modules/exams/PortalExams.tsx';
import { TutorSignIn } from './TutorSignIn.tsx';

/** O link basta para entrar. Sem ele, o tutor usa o WhatsApp e o código fixo. */
export function Portal() {
  const [code, setCode] = useState(() => location.hash.slice(1));
  const [inside, setInside] = useState(!code);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [clinic, setClinic] = useState<PortalContacts>();

  useEffect(() => {
    document.title = 'Acompanhamento de exames';
    // Outro link aberto na mesma aba.
    const changed = () => { setCode(location.hash.slice(1)); setInside(!location.hash.slice(1)); setAsking(false); setError(''); setClinic(undefined); };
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
    }, (failure) => {
      if (!current) return;
      setError(messageOf(failure));
      const known = failure instanceof ApiError ? failure.details as PortalContacts | undefined : undefined;
      if (known) applyBrand(known.brand_color);
      setClinic(known);
      setAsking(true);
    });
    return () => { current = false; };
  }, [code]);
  const signedOut = useCallback(() => {
    setInside(false);
    setAsking(true);
  }, []);
  const known = clinic ?? lastClinic();
  const enter = (entry: PortalEntry) => {
    applyBrand(entry.brand_color);
    // O link que não abriu sai do endereço, para recarregar a página não voltar a ele.
    history.replaceState(null, '', location.pathname);
    setCode('');
    setError('');
    setClinic(undefined);
    setAsking(false);
    setInside(true);
  };

  if (inside) return <PortalExams onSignedOut={signedOut} />;
  if (!asking) return <main className="sign-in"><p>Carregando</p></main>;
  return (
    <main className="sign-in">
      {clinic ? <p className="muted">{clinic.organization}</p> : <span className="logo">fluy</span>}
      <h1>Exames do seu pet</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <TutorSignIn onEnter={enter} />
      {known?.contacts.map(({ unit, phone }) => <ClinicContact key={unit} phone={phone} message="Olá! Preciso do link ou do código para ver os exames do meu pet." {...(clinic ? clinic.contacts.length > 1 && { unit } : { unit: known.organization })} />)}
      <a className="link" href="/">Sou da equipe da clínica</a>
    </main>
  );
}
