import type { PortalContacts, PortalExam, PortalHome } from '@fluy/contracts/api';
import { CalendarDays, CalendarPlus, ChevronLeft, CircleCheck, FileText, Hourglass, Images, Info, LogOut, MessageCircle, PawPrint, Share2, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { applyBrand } from '../../brand.ts';
import { Privacy } from '../../Privacy.tsx';
import { suggestedPrivacy } from '../../privacy.ts';
import { forget, remember, remembered } from '../../remember.ts';
import { longDate, shortDate } from './format.ts';
import { whatsappLink } from './message.ts';
import { inOrder, isNew, ongoing, onlyReport } from './portalOrder.ts';
import { fileUrl, TutorResult } from './TutorResult.tsx';

/** Exames de outros anos mostram o ano. */
const dated = (date: string, today: string) => (date.slice(0, 4) === today.slice(0, 4) ? shortDate(date) : `${shortDate(date)}/${date.slice(0, 4)}`);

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

/** Hoje, amanhã ou o dia por extenso. */
function dayName(date: string, today: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days === 0 ? 'hoje' : days === 1 ? 'amanhã' : longDate(date);
}

/** Situação do exame em poucas palavras, e a data que importa agora. */
function situation(exam: PortalExam, today: string): { icon: LucideIcon; label: string; date?: string; detail?: string } {
  const due = exam.due_on && (exam.due_on < today
    ? { date: `A previsão era ${longDate(exam.due_on)}`, detail: 'Está levando mais tempo que o previsto. Se tiver dúvida, fale com a clínica.' }
    : { date: `${exam.report_pending ? 'Laudo' : 'Resultado'} previsto para ${dayName(exam.due_on, today)}`, ...(exam.first_due_on && { detail: `A clínica mudou a previsão. Antes era ${shortDate(exam.first_due_on)}.` }) });
  if (exam.report_pending) return { icon: Images, label: 'Imagens prontas, falta o laudo', ...due };
  if (exam.report_id) return { icon: CircleCheck, label: 'Resultado pronto' };
  if (exam.stage !== 'requested') return { icon: Hourglass, label: 'Em andamento', ...due };
  return exam.scheduled_on && exam.scheduled_on >= today
    ? { icon: CalendarDays, label: 'Exame marcado', date: `Marcado para ${dayName(exam.scheduled_on, today)}` }
    : { icon: CalendarDays, label: 'Ainda não feito', detail: 'A previsão do resultado aparece aqui depois do exame.' };
}

/** Conversa com a unidade que atende o exame. */
export function ClinicContact({ phone, unit, message }: { phone: string; unit?: string; message: string }) {
  return <a className="button plain" href={whatsappLink(phone, message)} target="_blank" rel="noreferrer"><MessageCircle />{unit ? `Falar com ${unit}` : 'Falar com a clínica'}</a>;
}

/** Mensagem que já diz de qual exame a pessoa quer falar. */
function question(exam: PortalExam, today: string): string {
  const which = `o exame ${exam.type} de ${exam.pet}`;
  return ongoing(exam) && exam.due_on && exam.due_on < today
    ? `Olá! O resultado d${which} estava previsto para ${shortDate(exam.due_on)}. Vocês têm uma nova previsão?`
    : `Olá! Quero falar sobre ${which}.`;
}

function ExamCard({ exam, today, onOpen, onSeen }: { exam: PortalExam; today: string; onOpen: (id: string) => void; onSeen: () => void }) {
  const { icon: Icon, label, date, detail } = situation(exam, today);
  const fresh = isNew(exam);
  return (
    <li className={exam.report_id ? 'exam-card ready' : 'exam-card'}>
      <span className="badge"><Icon /></span>
      <div>
        <h3>{exam.type}</h3>
        <p className="situation">{label}{fresh && <span className="new">Novo</span>}</p>
        {date && <p className="date"><CalendarDays />{date}</p>}
        {exam.performed_on && <p className="muted">Exame feito em {dated(exam.performed_on, today)}</p>}
        {detail && <p>{detail}</p>}
        {exam.revised && <p className="notice info"><Info />{exam.report_id ? 'A clínica corrigiu este resultado. Use este no lugar do que você viu antes.' : 'A clínica retirou o resultado anterior para corrigir. Não use o que você viu antes. O novo aparece aqui.'}</p>}
      </div>
      {exam.report_id && onlyReport(exam) ? (
        <div className="actions">
          <a className={`button ${fresh ? 'primary' : 'secondary'}`} href={fileUrl(exam.report_id)} target="_blank" rel="noreferrer" onClick={onSeen}><FileText />Abrir resultado</a>
          <button className="link" onClick={() => onOpen(exam.id)}><Share2 />Baixar ou enviar</button>
        </div>
      ) : exam.report_id && <button className={fresh ? 'primary' : 'secondary'} onClick={() => onOpen(exam.id)}><FileText />{exam.has_report === false ? 'Ver imagens' : 'Ver resultado'}</button>}
    </li>
  );
}

const preview = 6;

/** Todos os exames de um pet. Os mais antigos ficam atrás de um botão. */
function PetExams({ pet, exams, today, onOpen, onSeen }: { pet?: string; exams: PortalExam[]; today: string; onOpen: (id: string) => void; onSeen: () => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? exams : exams.filter((exam, index) => index < preview || isNew(exam) || ongoing(exam));
  return (
    <section className="pet-exams">
      {pet && <h2><PawPrint />{pet}</h2>}
      <ul>{shown.map((exam) => <ExamCard key={exam.id} exam={exam} today={today} onOpen={onOpen} onSeen={onSeen} />)}</ul>
      {shown.length < exams.length && <button className="link" onClick={() => setAll(true)}>Ver os exames mais antigos ({exams.length - shown.length})</button>}
    </section>
  );
}

/** Próximo dia com resultado previsto. */
const nextDue = (exams: PortalExam[], from: string) => exams.filter((exam) => ongoing(exam) && exam.due_on && exam.due_on >= from).map((exam) => exam.due_on!).sort()[0];

/** Em uma frase, o que a pessoa veio saber. */
function summary(exams: PortalExam[], today: string): string {
  const fresh = exams.filter(isNew).length;
  if (fresh) return fresh === 1 ? 'Há um resultado novo para você ver.' : `Há ${fresh} resultados novos para você ver.`;
  const next = nextDue(exams, today);
  if (next) return `O próximo resultado está previsto para ${dayName(next, today)}. Ele aparece nesta página: ${next === today ? 'volte mais tarde' : 'volte a partir desse dia'}.`;
  return exams.some(ongoing) ? 'O resultado aparece nesta página quando ficar pronto.' : 'Todos os resultados estão prontos.';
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
    // De volta à lista, o que foi aberto deixa de ser novo.
    const back = () => { setOpened(history.state?.exam); void load(); };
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
  // O laudo abre em outra aba. Voltar para cá já atualiza; isto cobre o aparelho que só baixa o arquivo.
  const seen = () => { setTimeout(() => void load(), 3000); };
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
  const exams = inOrder(home.exams);
  // Com um exame só, o resultado abre direto.
  const result = exams.find((exam) => exam.report_id && (exam.id === opened || exams.length === 1));
  const pets = [...new Set(exams.map((exam) => exam.pet))];
  const reminder = nextDue(exams.filter((exam) => exam.due_on !== home.today), home.today);
  // Um botão por unidade, com a mensagem do exame aberto, do atrasado ou do único.
  const contacts = [...new Map((result ? [result] : exams).filter((exam) => exam.unit_phone).map((exam) => [exam.unit_phone!, exam.unit])).entries()];
  const messageTo = (phone: string) => {
    const here = result ? [result] : exams.filter((exam) => exam.unit_phone === phone);
    const about = here.find((exam) => ongoing(exam) && exam.due_on && exam.due_on < home.today) ?? (here.length === 1 ? here[0] : undefined);
    return about ? question(about, home.today) : `Olá! Quero falar sobre os exames de ${new Intl.ListFormat('pt-BR').format(new Set(here.map((exam) => exam.pet)))}.`;
  };
  return (
    <main className={result ? 'portal' : 'portal home'}>
      <header>
        {result && exams.length > 1 ? <button className="link" onClick={() => history.back()}><ChevronLeft />Todos os exames</button> : <span className="muted">{home.organization}</span>}
        <button className="link" onClick={leave}><LogOut />Sair</button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {result ? <TutorResult key={result.id} exam={result} today={home.today} onSignedOut={onSignedOut} onFailed={load} />
        : !exams.length ? <h1>Nenhum exame por aqui ainda</h1> : (
          <>
            <div><h1>{pets.length === 1 ? `Exames de ${pets[0]}` : 'Exames dos seus pets'}</h1><p>{summary(exams, home.today)}</p></div>
            {reminder && !exams.some(isNew) && <a className="button secondary" href={`/api/portal/reminder?date=${reminder}`}><CalendarPlus />Lembrar em {shortDate(reminder)} na minha agenda</a>}
            {pets.map((pet) => <PetExams key={pet} {...(pets.length > 1 && { pet })} exams={exams.filter((exam) => exam.pet === pet)} today={home.today} onOpen={open} onSeen={seen} />)}
          </>
        )}
      {contacts.map(([phone, unit]) => <ClinicContact key={phone} phone={phone} {...(contacts.length > 1 && { unit })} message={messageTo(phone)} />)}
      <footer className="muted">Acompanhamento feito com <span className="logo">fluy</span><Privacy organization={home.organization} text={home.privacy_notice ?? suggestedPrivacy(home.organization)} /></footer>
    </main>
  );
}
