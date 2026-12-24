import type { PortalContacts, PortalExam, PortalHome } from '@fluy/contracts/api';
import { CalendarDays, ChevronRight, CircleCheck, Hourglass, Info, MessageCircle, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { applyBrand } from '../../brand.ts';
import { Dialog } from '../../Dialog.tsx';
import { forget, remember, remembered } from '../../remember.ts';
import { mediumDate, shortDate, weekday } from './format.ts';
import { whatsappLink } from './message.ts';
import { TutorResult } from './TutorResult.tsx';

const recent = (exam: PortalExam) => !!exam.published_at && Date.now() - Date.parse(exam.published_at) < 7 * 86_400_000;

/** Resultado que está no ar e ninguém abriu ainda. */
const isNew = (exam: PortalExam) => !!exam.report_id && exam.opened === false;
/** Exames de outros anos mostram o ano. */
const dated = (date: string, today: string) => (date.slice(0, 4) === today.slice(0, 4) ? shortDate(date) : `${shortDate(date)}/${date.slice(0, 4)}`);

/** O exame que a pessoa veio ver: o resultado novo, o que ficou pronto há pouco ou, senão, o em andamento com a previsão mais próxima. */
function firstExam(exams: PortalExam[]): PortalExam | undefined {
  return exams.filter(isNew).sort((a, b) => b.published_at!.localeCompare(a.published_at!))[0]
    ?? exams.filter(recent).sort((a, b) => b.published_at!.localeCompare(a.published_at!))[0]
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

/** Situação na lista de exames do pet. */
function status(exam: PortalExam, today: string): [string, LucideIcon] {
  if (exam.report_pending) return ['Falta o laudo', Hourglass];
  if (exam.report_id) return ['Pronto', CircleCheck];
  if (exam.stage !== 'requested') return ['Em andamento', Hourglass];
  return [exam.scheduled_on && exam.scheduled_on >= today ? `Marcado para ${shortDate(exam.scheduled_on)}` : 'Ainda não feito', CalendarDays];
}

/** Conversa com a unidade que atende o exame. */
export function ClinicContact({ phone, unit, message }: { phone: string; unit?: string; message: string }) {
  return <a className="button plain" href={whatsappLink(phone, message)} target="_blank" rel="noreferrer"><MessageCircle />{unit ? `Falar com ${unit}` : 'Falar com a clínica'}</a>;
}

/** Mensagem que já diz de qual exame a pessoa quer falar. */
function question(exam: PortalExam, today: string): string {
  const which = `o exame ${exam.type} de ${exam.pet}`;
  return (!exam.report_id || exam.report_pending) && exam.due_on && exam.due_on < today
    ? `Olá! O resultado d${which} estava previsto para ${shortDate(exam.due_on)}. Vocês têm uma nova previsão?`
    : `Olá! Quero falar sobre ${which}.`;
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
      {exam.revised && <p className="notice info"><Info />A clínica retirou o resultado anterior para corrigir. Não use o que você viu antes. O novo aparece aqui.</p>}
      {exam.due_on && (
        <div className="forecast">
          <span className="label"><CalendarDays />{late ? 'A previsão era' : 'Resultado previsto'}</span>
          <strong>{mediumDate(exam.due_on)}</strong>
          <span>{weekday(exam.due_on)}{exam.first_due_on && `. Antes era ${mediumDate(exam.first_due_on)}`}</span>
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
          : 'O exame já foi feito. O resultado aparece nesta página quando ficar pronto. Volte a partir do dia previsto.'}</p>
    </>
  );
}

/** Outros resultados que ainda não foram abertos, para ninguém ver só o primeiro. */
function FreshResults({ exams, onOpen }: { exams: PortalExam[]; onOpen: (id: string) => void }) {
  return (
    <section className="fresh">
      <h2>{exams.length === 1 ? 'Mais um resultado novo' : `Mais ${exams.length} resultados novos`}</h2>
      {exams.map((item) => <button key={item.id} onClick={() => onOpen(item.id)}><span><strong>{item.pet}</strong>{item.type}</span><ChevronRight /></button>)}
    </section>
  );
}

const preview = 5;

/** Os outros exames de um pet. Os mais antigos ficam atrás de um botão. */
function ExamList({ title, exams, today, onOpen }: { title: string; exams: PortalExam[]; today: string; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="others">
      <h2>{title}</h2>
      <ul>
        {(all ? exams : exams.slice(0, preview)).map((item) => {
          const [label, Icon] = status(item, today);
          return (
            <li key={item.id}>
              <button onClick={() => onOpen(item.id)}>
                <span><strong>{item.type}</strong>{item.performed_on ? `Feito em ${dated(item.performed_on, today)}` : `Pedido em ${dated(item.requested_on, today)}`}</span>
                <span className={item.report_id && !item.report_pending ? 'ready' : 'muted'}><Icon />{label}<ChevronRight /></span>
              </button>
            </li>
          );
        })}
      </ul>
      {!all && exams.length > preview && <button className="link" onClick={() => setAll(true)}>Ver todos ({exams.length})</button>}
    </section>
  );
}

export function PortalExams({ onSignedOut }: { onSignedOut: () => void }) {
  const [home, setHome] = useState<PortalHome>();
  const [error, setError] = useState('');
  // O exame aberto fica no histórico, para o botão voltar do celular funcionar.
  const [opened, setOpened] = useState<string | undefined>(() => history.state?.exam);

  // Abrir o resultado muda a ordem, mas não pode trocar o exame que está na tela.
  const [first, setFirst] = useState<string>();

  const load = useCallback(async () => {
    try {
      const data = await api<PortalHome>('GET', '/api/portal/exams');
      applyBrand(data.brand_color);
      setHome(data);
      setFirst((current) => current ?? firstExam(data.exams)?.id);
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
  const main = home.exams.find((item) => item.id === opened) ?? home.exams.find((item) => item.id === first) ?? firstExam(home.exams);
  const others = home.exams.filter((item) => item !== main);
  const fresh = others.filter(isNew);
  const rest = others.filter((item) => !isNew(item));
  // Primeiro o pet que está na tela, depois os outros por nome.
  const pets = [...new Set(rest.map((item) => item.pet))].sort((a, b) => Number(b === main?.pet) - Number(a === main?.pet) || a.localeCompare(b, 'pt-BR'));
  return (
    <main className="portal">
      <p className="muted">{home.organization}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!main ? <h1>Nenhum exame por aqui ainda</h1>
        : main.report_id ? <TutorResult key={main.id} exam={main} today={home.today} onSignedOut={onSignedOut} onFailed={load} /> : <Ongoing exam={main} today={home.today} />}
      {main?.unit_phone && <ClinicContact phone={main.unit_phone} message={question(main, home.today)} />}
      {fresh.length > 0 && <FreshResults exams={fresh} onOpen={open} />}
      {pets.map((pet) => <ExamList key={pet} title={pet === main?.pet ? `Outros exames de ${pet}` : `Exames de ${pet}`} exams={rest.filter((item) => item.pet === pet)} today={home.today} onOpen={open} />)}
      <footer className="muted">Acompanhamento feito com <span className="logo">fluy</span>{home.privacy_notice && <Privacy organization={home.organization} text={home.privacy_notice} />}<button className="link" onClick={leave}>Sair</button></footer>
    </main>
  );
}
