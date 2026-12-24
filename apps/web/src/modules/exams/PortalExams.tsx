import type { PortalContacts, PortalExam, PortalHome } from '@fluy/contracts/api';
import { CalendarDays, ChevronRight, CircleCheck, Download, FileText, Hourglass, Images, MessageCircle, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { applyBrand } from '../../brand.ts';
import { Dialog } from '../../Dialog.tsx';
import { forget, remember, remembered } from '../../remember.ts';
import { useFiles } from './files.ts';
import { longDate, mediumDate, shortDate, weekday } from './format.ts';
import { whatsappLink } from './message.ts';

const recent = (exam: PortalExam) => !!exam.published_at && Date.now() - Date.parse(exam.published_at) < 7 * 86_400_000;

/** O exame que a pessoa veio ver: o que acabou de ficar pronto ou, senão, o em andamento com a previsão mais próxima. */
function firstExam(exams: PortalExam[]): PortalExam | undefined {
  return exams.filter(recent).sort((a, b) => b.published_at!.localeCompare(a.published_at!))[0]
    ?? exams.filter((exam) => exam.stage !== 'published').sort((a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9'))[0] ?? exams[0];
}

/** Guarda no aparelho só a clínica e o WhatsApp dela, para quem perder o código saber com quem falar. */
function rememberClinic({ organization, exams }: PortalHome) {
  const phone = exams.find((exam) => exam.unit_phone)?.unit_phone;
  if (phone) remember('clinic', JSON.stringify({ organization, phone }));
}
export function lastClinic(): Pick<PortalContacts, 'organization' | 'contacts'> | undefined {
  try {
    const { organization, phone } = JSON.parse(remembered('clinic') ?? '') as { organization: unknown; phone: unknown };
    return typeof organization === 'string' && typeof phone === 'string' ? { organization, contacts: [{ unit: organization, phone }] } : undefined;
  } catch {
    return undefined;
  }
}

/** Situação na lista de outros exames. */
function status(exam: PortalExam, today: string): [string, LucideIcon] {
  if (exam.report_id) return ['Pronto', CircleCheck];
  if (exam.stage !== 'requested') return ['Em andamento', Hourglass];
  return [exam.scheduled_on && exam.scheduled_on >= today ? `Marcado para ${shortDate(exam.scheduled_on)}` : 'Ainda não feito', CalendarDays];
}

/** Conversa com a unidade que atende o exame. */
export function ClinicContact({ phone, unit }: { phone: string; unit?: string }) {
  return <a className="button plain" href={whatsappLink(phone)} target="_blank" rel="noreferrer"><MessageCircle />{unit ? `Falar com ${unit}` : 'Falar com a clínica'}</a>;
}

function Privacy({ organization, text }: { organization: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="link" onClick={() => setOpen(true)}>Privacidade</button>
      {open && (
        <Dialog title="Privacidade" dismiss="Fechar" onClose={() => setOpen(false)}>
          <p className="muted">{organization}</p>
          <p className="text">{text}</p>
        </Dialog>
      )}
    </>
  );
}

function Ongoing({ exam, today }: { exam: PortalExam; today: string }) {
  const late = !!exam.due_on && exam.due_on < today;
  const scheduled = !exam.due_on && exam.scheduled_on && exam.scheduled_on >= today ? exam.scheduled_on : null;
  return (
    <>
      <h1>{exam.type} de {exam.pet}</h1>
      {exam.due_on && (
        <div className="forecast">
          <span className="label"><CalendarDays />{late ? 'A previsão era' : 'Resultado previsto'}</span>
          <strong>{mediumDate(exam.due_on)}</strong>
          <span>{weekday(exam.due_on)}</span>
        </div>
      )}
      {scheduled && (
        <div className="forecast">
          <span className="label"><CalendarDays />Exame marcado para</span>
          <strong>{mediumDate(scheduled)}</strong>
          <span>{weekday(scheduled)}</span>
        </div>
      )}
      <p>{!exam.due_on ? 'O exame ainda vai ser feito. A previsão do resultado aparece aqui depois.'
        : late ? 'O resultado está levando mais tempo que o previsto. Se tiver dúvida, fale com a clínica.'
          : 'O exame já foi feito. A clínica avisa pelo WhatsApp quando o resultado sair.'}</p>
    </>
  );
}

function Ready({ exam, today, onSignedOut }: { exam: PortalExam; today: string; onSignedOut: () => void }) {
  const { report, images, error } = useFiles('/api/portal/files', exam.has_report ? exam.report_id : null, exam.image_ids, onSignedOut);
  const total = exam.image_ids.length;
  return (
    <>
      <div><CircleCheck className="done" /><h1>{exam.report_pending ? `As imagens de ${exam.pet} estão prontas` : `O resultado de ${exam.pet} está pronto`}</h1><p className="muted">{exam.type}{exam.performed_on && `, exame feito em ${longDate(exam.performed_on)}`}</p></div>
      {error && <p className="error" role="alert">{error}</p>}
      {exam.message && <p className="message">{exam.message}</p>}
      {exam.report_pending && <p>As imagens já estão aqui. O laudo ainda vai ser enviado{exam.due_on && exam.due_on >= today ? `, com previsão para ${longDate(exam.due_on)}` : ''}.</p>}
      {!exam.has_report ? null : report ? (
        <div className="stack">
          <a className="button primary" href={report} target="_blank" rel="noreferrer"><FileText />Abrir laudo</a>
          <a className="button plain" href={report} download={`Laudo de ${exam.pet}.pdf`}><Download />Baixar laudo</a>
        </div>
      ) : !error && <p className="muted">Carregando o laudo</p>}
      {total > 0 && (
        <section className="stack">
          <h2><Images />{total === 1 ? 'Imagem' : `${total} imagens`}</h2>
          {images.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Imagem ${index + 1} de ${total}`} /></a>)}
          {images.length < total && !error && <p className="muted">Carregando as imagens</p>}
        </section>
      )}
      <p className="muted">Em caso de dúvida, converse com a clínica antes de mudar qualquer tratamento.</p>
    </>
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
      rememberClinic(data);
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

  function open(id: string) {
    history.pushState({ exam: id }, '');
    setOpened(id);
  }
  async function leave() {
    try {
      await api('DELETE', '/api/portal/session');
      // Quem sai pode estar em um aparelho emprestado.
      forget('clinic');
      history.replaceState(null, '', location.pathname);
      onSignedOut();
    } catch (failure) {
      setError(messageOf(failure));
    }
  }
  const main = home.exams.find((item) => item.id === opened) ?? firstExam(home.exams);
  const others = home.exams.filter((item) => item !== main);
  return (
    <main className="portal">
      <p className="muted">{home.organization}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!main ? <h1>Nenhum exame por aqui ainda</h1>
        : main.report_id ? <Ready key={main.id} exam={main} today={home.today} onSignedOut={onSignedOut} /> : <Ongoing exam={main} today={home.today} />}
      {main?.unit_phone && <ClinicContact phone={main.unit_phone} />}
      {others.length > 0 && (
        <section className="others">
          <h2>Outros exames</h2>
          <ul>
            {others.map((item) => {
              const [label, Icon] = status(item, home.today);
              return (
                <li key={item.id}>
                  <button onClick={() => open(item.id)}>
                    <span><strong>{item.pet}</strong>{item.type}{item.performed_on && `, ${shortDate(item.performed_on)}`}</span>
                    <span className={item.report_id ? 'ready' : 'muted'}><Icon />{label}<ChevronRight /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <footer className="muted">Acompanhamento feito com <span className="logo">fluy</span>{home.privacy_notice && <Privacy organization={home.organization} text={home.privacy_notice} />}<button className="link" onClick={leave}>Sair</button></footer>
    </main>
  );
}
