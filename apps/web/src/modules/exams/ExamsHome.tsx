import type { ExamCommand, Organization, Panel, PanelExam } from '@fluy/contracts/api';
import { urgency, type Urgency } from '@fluy/contracts/exams';
import { formatPhone } from '@fluy/contracts/phone';
import { BellRing, CalendarDays, Check, CircleAlert, CircleCheck, ClipboardList, Clock, Eye, Hourglass, MessageCircle, Pencil, Plus, Search, Upload, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { ChangeExam, type Change } from './ChangeExam.tsx';
import { dueText, greeting, matches, scheduleText, shortDate } from './format.ts';
import { LinkDialog, type Contact } from './LinkDialog.tsx';
import { RegisterExam } from './RegisterExam.tsx';
import { PublishedResult, SendResult } from './ResultDialog.tsx';

const groups: [Urgency, string, LucideIcon][] = [['late', 'Atrasados', CircleAlert], ['today', 'Hoje', Clock], ['published', 'Falta avisar o tutor', BellRing], ['on_time', 'Próximos', CalendarDays], ['waiting', 'A fazer', ClipboardList]];

export function ExamsHome({ organization, onSignedOut }: { organization: Organization; onSignedOut: () => void }) {
  const [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState('');
  const [notice, setNoticeText] = useState('');
  const [suggested, setSuggested] = useState<Contact>();
  const [contact, setContact] = useState<Contact>();
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [onlyMine, setOnlyMine] = useState(true);
  const [showPublished, setShowPublished] = useState(false);
  const [published, setPublished] = useState<PanelExam[]>();
  const [sending, setSending] = useState<PanelExam>();
  const [changing, setChanging] = useState<{ exam: PanelExam; start: Change }>();
  const [opened, setOpened] = useState<PanelExam>();
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState('');
  const can = (permission: string) => organization.permissions.includes(permission);

  const failed = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
    else setError(messageOf(failure));
  }, [onSignedOut]);
  const load = useCallback(async () => {
    try {
      const [current, sent] = await Promise.all([
        api<Panel>('GET', '/api/exams', undefined, organization.id),
        showPublished ? api<PanelExam[]>('GET', '/api/exams/published', undefined, organization.id) : undefined,
      ]);
      setPanel(current);
      if (sent) setPublished(sent);
      setError('');
    } catch (failure) {
      failed(failure);
    }
  }, [organization.id, showPublished, failed]);
  useEffect(() => {
    void load();
    // Quem deixa a tela aberta o dia todo vê os prazos atualizados ao voltar para ela.
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  /** Aviso no topo, com a opção de avisar o tutor quando fizer sentido. */
  function setNotice(message: string, next?: Contact) {
    setNoticeText(message);
    setSuggested(next);
  }
  function finished(message: string, next?: Contact) {
    setSending(undefined);
    setOpened(undefined);
    setChanging(undefined);
    setNotice(message, next);
    void load();
  }

  async function markDone(exam: PanelExam, today: string) {
    const command: ExamCommand = { kind: 'perform', date: today };
    setBusy(exam.id);
    setNotice('');
    try {
      await api('POST', '/api/exams/change', { id: exam.id, version: exam.version, command }, organization.id);
      await load();
    } catch (failure) {
      // Recarrega antes de avisar, para a pessoa já ver o que mudou.
      if (failure instanceof ApiError && failure.code === 'stale') await load();
      failed(failure);
    } finally {
      setBusy('');
    }
  }

  if (!can('exams.view')) return <p>Sua conta não tem acesso à central de exames. Fale com a administração da clínica.</p>;
  if (!organization.units.length) return <p>Sua conta ainda não foi ligada a uma unidade. Fale com a administração da clínica.</p>;
  if (!panel) return error ? <><p className="error" role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>;

  // Quem não vê os exames dos colegas não precisa do filtro.
  const canFilterMine = can('exams.view_all') && panel.professionals.some((item) => item.mine);
  const inScope = (exam: PanelExam) => (!canFilterMine || !onlyMine || exam.mine) && (!unitId || exam.unitId === unitId);
  // Sem permissão para avisar, o grupo “Falta avisar” não ajudaria.
  const scoped = panel.exams.filter((exam) => inScope(exam) && (exam.stage !== 'published' || can('core.links')));
  const localDay = (moment: string) => new Date(moment).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const visible = (showPublished ? published ?? [] : scoped).filter((exam) => inScope(exam) && matches(exam, search));
  const change = (exam: PanelExam, start: Change) => { setNotice(''); setChanging({ exam, start }); };
  const row = (exam: PanelExam) => {
    return (
      <li key={exam.id}>
        <div className="pet"><strong>{exam.pet}</strong><span>{exam.type}{organization.units.length > 1 && !unitId && `, ${exam.unit}`}</span>{exam.performedOn && <span>Feito em {shortDate(exam.performedOn)} por {exam.performer}</span>}</div>
        <div className="tutor">{exam.tutor && <b>{exam.tutor}</b>}<span>{formatPhone(exam.phone)}</span></div>
        {exam.publishedAt
          ? <div className="due"><strong>{exam.seenAt ? `Tutor abriu em ${localDay(exam.seenAt)}` : exam.notifiedAt ? `Avisado em ${localDay(exam.notifiedAt)}` : 'Tutor não avisado'}</strong><span>Publicado em {localDay(exam.publishedAt)}</span></div>
          : <div className="due"><strong>{exam.dueOn ? dueText(exam.dueOn, panel.today) : scheduleText(exam.scheduledOn, panel.today)}</strong><span>{exam.dueOn ? `Prazo ${shortDate(exam.dueOn)}` : `${exam.scheduledOn && exam.scheduledOn < panel.today ? `Marcado para ${shortDate(exam.scheduledOn)}, com` : 'Com'} ${exam.responsible}`}</span>{exam.performer && exam.performer !== exam.responsible && <span>Envio por {exam.responsible}</span>}</div>}
        <div className="action">
          {can('exams.publish') && exam.stage === 'processing' && <button className="primary" onClick={() => { setNotice(''); setSending(exam); }} aria-label={`Enviar resultado: ${exam.type} de ${exam.pet}`}><Upload />Enviar resultado</button>}
          {exam.reportId && <button className="secondary" onClick={() => { setNotice(''); setOpened(exam); }} aria-label={`Ver resultado: ${exam.type} de ${exam.pet}`}><Eye />Ver resultado</button>}
          {can('exams.manage') && exam.stage === 'requested' && <button className="secondary" disabled={busy === exam.id} onClick={() => exam.scheduledOn && exam.scheduledOn < panel.today ? change(exam, 'perform') : markDone(exam, panel.today)} aria-label={`Já foi feito: ${exam.type} de ${exam.pet}`}><Check />Já foi feito</button>}
          {can('exams.manage') && !exam.reportId && <button className="link" onClick={() => change(exam, exam.stage === 'requested' ? 'schedule' : 'reschedule')} aria-label={`Alterar: ${exam.type} de ${exam.pet}`}><Pencil />Alterar</button>}
          {exam.reportId && !exam.notifiedAt && !exam.seenAt && can('core.links') && <button className="primary" onClick={() => setContact({ examId: exam.id, phone: exam.phone, ready: true })} aria-label={`Avisar tutor: ${exam.type} de ${exam.pet}`}><MessageCircle />Avisar tutor</button>}
          {!exam.reportId && can('core.links') && <button className="link" onClick={() => setContact({ examId: exam.id, phone: exam.phone, ready: false })} aria-label={`Avisar tutor: ${exam.type} de ${exam.pet}`}><MessageCircle />Avisar tutor</button>}
        </div>
      </li>
    );
  };
  const pending = scoped.filter((exam) => exam.stage === 'processing' && ['late', 'today'].includes(urgency(exam, panel.today))).length;

  return (
    <>
      <div className="heading">
        <div>
          <p className="muted">{greeting(organization.person, panel.today)}</p>
          <h1>{pending === 0 ? 'Nenhum resultado para enviar hoje' : pending === 1 ? '1 resultado para enviar hoje' : `${pending} resultados para enviar hoje`}</h1>
        </div>
        {can('exams.register') && organization.units.length > 0 && <button className="primary large" onClick={() => { setNotice(''); setRegistering(true); }}><Plus />Registrar exame</button>}
      </div>
      <div className="filters">
        <label className="search">Buscar<span className="with-icon"><Search /><input type="search" placeholder="Pet, tutor ou celular" value={search} onChange={(event) => setSearch(event.target.value)} /></span></label>
        {organization.units.length > 1 && (
          <label className="unit">Unidade
            <select value={unitId} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Todas</option>
              {organization.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          </label>
        )}
        {canFilterMine && (
          <div className="chips" role="group" aria-label="Quais exames mostrar">
            <button aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>Meus exames</button>
            <button aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>Todos</button>
          </div>
        )}
        <div className="chips" role="group" aria-label="Situação dos exames">
          <button aria-pressed={!showPublished} onClick={() => setShowPublished(false)}><Hourglass />Em andamento</button>
          <button aria-pressed={showPublished} onClick={() => setShowPublished(true)}><CircleCheck />Prontos</button>
        </div>
      </div>
      <div role="status">{notice && <div className="notice"><p><CircleCheck />{notice}</p>{suggested && can('core.links') && <button className="primary" onClick={() => setContact(suggested)}><MessageCircle />Avisar tutor</button>}</div>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {!visible.length && <p className="empty">{search ? 'Nenhum exame encontrado.' : showPublished ? (published ? 'Nenhum resultado publicado.' : 'Carregando') : 'Nenhum exame em andamento.'}</p>}
      {showPublished ? visible.length > 0 && <section className="group"><ul>{visible.map(row)}</ul></section> : groups.map(([kind, title, Icon]) => {
        const exams = visible.filter((exam) => urgency(exam, panel.today) === kind);
        return exams.length > 0 && <section key={kind} className={`group ${kind}`}><h2><Icon />{title}<span>{exams.length}</span></h2><ul>{exams.map(row)}</ul></section>;
      })}
      {opened && (
        <PublishedResult organization={organization} exam={opened} onSignedOut={onSignedOut} onClose={() => setOpened(undefined)} onDone={finished}
          onReplace={() => { setSending(opened); setOpened(undefined); }}
          onLink={() => { setContact({ examId: opened.id, phone: opened.phone, ready: true }); setOpened(undefined); }} />
      )}
      {sending && <SendResult organization={organization} exam={sending} onSignedOut={onSignedOut} onClose={() => setSending(undefined)}
        onDone={(message) => finished(message, { examId: sending.id, phone: sending.phone, ready: true })} />}
      {changing && <ChangeExam organization={organization} panel={panel} exam={changing.exam} start={changing.start} onSignedOut={onSignedOut} onClose={() => setChanging(undefined)} onDone={finished} />}
      {contact && <LinkDialog organization={organization} contact={contact} onSignedOut={onSignedOut} onClose={() => setContact(undefined)}
        onNotified={() => { setContact(undefined); finished('Tutor avisado.'); }}
        onPhoneChanged={(changed) => { setContact(changed); setSuggested(undefined); void load(); }} />}
      {registering && (
        <RegisterExam organization={organization} panel={panel} unitId={unitId} onSignedOut={onSignedOut} onClose={() => setRegistering(false)}
          onRegistered={(message, next) => { setRegistering(false); finished(message, next); }} />
      )}
    </>
  );
}
