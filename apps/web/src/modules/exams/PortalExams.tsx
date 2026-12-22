import type { PortalExam, PortalHome } from '@fluy/contracts/api';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { applyBrand } from '../../brand.ts';
import { useFiles } from './files.ts';
import { longDate, shortDate } from './format.ts';

const stages = ['Recebido', 'Em análise', 'Em revisão', 'Pronto'];
const steps = { requested: 0, waiting: 0, processing: 1, review: 2, published: 3 } as const;
const titles = { requested: 'foi registrado', waiting: 'foi registrado', processing: 'está em análise', review: 'está em revisão', published: 'está pronto' } as const;
// Pontos da linha ondulada e o trecho que chega a cada um.
const points = [[40, 96], [143, 40], [247, 96], [350, 40]] as const;
const curves = ['M-20 60C0 96 20 96 40 96', 'C60 96 105 40 143 40', 'C181 40 205 96 247 96', 'C289 96 310 40 350 40', 'C390 40 400 70 420 80'];

const recent = (exam: PortalExam) => !!exam.published_at && Date.now() - Date.parse(exam.published_at) < 7 * 86_400_000;

function forecast(exam: PortalExam, today: string): string {
  if (!exam.due_on) return 'A previsão aparece aqui depois que o exame for feito.';
  if (exam.due_on < today) return 'Está levando mais tempo que o previsto. Se tiver dúvida, fale com a clínica.';
  return `Resultado previsto para ${longDate(exam.due_on)}. A clínica avisa pelo WhatsApp.`;
}

function Progress({ step }: { step: number }) {
  return (
    <div className="progress">
      <svg role="img" aria-label={`Andamento: ${stages[step]}, etapa ${step + 1} de 4`} viewBox="0 0 390 130">
        <path d={curves.join('')} opacity=".35" />
        <path d={curves.slice(0, step === 3 ? 5 : step + 1).join('')} />
        {points.map(([x, y], index) => <circle key={x} cx={x} cy={y} r={index === step ? 19 : 11} className={index > step ? 'next' : ''} />)}
        <circle cx={points[step]![0]} cy={points[step]![1]} r="9" className="here" />
      </svg>
      <div className="stages" aria-hidden="true">{stages.map((stage, index) => <span key={stage} className={index === step ? 'current' : ''}>{stage}</span>)}</div>
    </div>
  );
}

function Result({ exam, onBack, onSignedOut }: { exam: PortalExam; onBack: () => void; onSignedOut: () => void }) {
  const { report, images, error } = useFiles('/api/portal/files', exam.report_id, exam.image_ids, onSignedOut);
  return (
    <main className="portal-page">
      <button className="link" onClick={onBack}>Voltar</button>
      <div><h1>O resultado de {exam.pet} está pronto</h1><p className="muted">{exam.type}{exam.performed_on && `, feito em ${longDate(exam.performed_on)}`}</p></div>
      {error && <p className="error" role="alert">{error}</p>}
      {report ? <a className="button primary" href={report} target="_blank" rel="noreferrer">Abrir laudo</a> : !error && <p className="hint">Carregando o laudo</p>}
      {report && <a className="button secondary" href={report} download={`Laudo de ${exam.pet}.pdf`}>Baixar laudo</a>}
      {exam.image_ids.length > 0 && (
        <section className="pictures" aria-label="Imagens do exame">
          {images.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Imagem ${index + 1} de ${exam.image_ids.length}`} /></a>)}
          {images.length < exam.image_ids.length && !error && <p className="hint">Carregando as imagens</p>}
        </section>
      )}
      <p className="muted">Em caso de dúvida, converse com a clínica antes de mudar qualquer tratamento.</p>
    </main>
  );
}

export function PortalExams({ onSignedOut }: { onSignedOut: () => void }) {
  const [home, setHome] = useState<PortalHome>();
  const [error, setError] = useState('');
  // O exame aberto fica no histórico, para o botão voltar do celular funcionar.
  const [opened, setOpened] = useState<string | undefined>(() => history.state?.exam);

  const load = useCallback(async () => {
    try {
      const data = await api<PortalHome>('GET', '/api/portal/exams');
      applyBrand(data.brand_color);
      setHome(data);
      setError('');
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    }
  }, [onSignedOut]);
  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    const back = () => setOpened(history.state?.exam);
    document.addEventListener('visibilitychange', refresh);
    addEventListener('popstate', back);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      removeEventListener('popstate', back);
    };
  }, [load]);
  useEffect(() => { scrollTo(0, 0); }, [opened]);

  if (!home) return <main className="sign-in">{error ? <><p role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>}</main>;
  const exam = home.exams.find((item) => item.id === opened && item.report_id);
  if (exam) return <Result exam={exam} onBack={() => history.back()} onSignedOut={onSignedOut} />;

  function open(id: string) {
    history.pushState({ exam: id }, '');
    setOpened(id);
  }
  // Primeiro o que acabou de ficar pronto; depois o em andamento com a previsão mais próxima.
  const main = home.exams.filter(recent).sort((a, b) => b.published_at!.localeCompare(a.published_at!))[0]
    ?? home.exams.filter((item) => item.stage !== 'published').sort((a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9'))[0] ?? home.exams[0];
  const others = home.exams.filter((item) => item !== main);
  return (
    <main className="portal">
      <section className="now">
        <p>{home.organization}</p>
        {main ? (
          <>
            <div><h1>{main.stage === 'published' ? 'O resultado' : 'O exame'} de {main.pet} {titles[main.stage]}</h1><p>{main.type}. {main.stage === 'published' ? '' : forecast(main, home.today)}</p></div>
            <Progress step={steps[main.stage]} />
            {main.report_id && <button className="large" onClick={() => open(main.id)}>Ver resultado</button>}
          </>
        ) : <h1>Nenhum exame por aqui ainda</h1>}
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {others.length > 0 && (
        <section className="others">
          <h2>Outros exames</h2>
          <ul>
            {others.map((item) => (
              <li key={item.id}>
                <div><strong>{item.pet}</strong><span>{item.type}, {shortDate(item.performed_on ?? item.requested_on)}</span></div>
                {item.report_id
                  ? <button className="secondary" onClick={() => open(item.id)} aria-label={`Ver resultado: ${item.type} de ${item.pet}`}>Ver resultado</button>
                  : <span>{stages[steps[item.stage]]}{item.due_on && item.due_on >= home.today && <><br />Previsto {shortDate(item.due_on)}</>}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="muted">Acompanhamento feito com <span className="logo">fluy</span></footer>
    </main>
  );
}
