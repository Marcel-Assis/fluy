import type { ExamCommand, Organization, Panel, PanelExam } from '@fluy/contracts/api';
import { urgency, type Urgency } from '@fluy/contracts/exams';
import { formatPhone } from '@fluy/contracts/phone';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { dueText, greeting, matches, shortDate } from './format.ts';
import { LinkDialog, type Contact } from './LinkDialog.tsx';
import { RegisterExam } from './RegisterExam.tsx';
import { PublishedResult, SendResult } from './ResultDialog.tsx';

const groups: [Urgency, string][] = [['late', 'Atrasados'], ['today', 'Vencem hoje'], ['on_time', 'No prazo'], ['waiting', 'A realizar']];
const steps = { requested: ['Registrado', 1], waiting: ['Aguardando', 1], processing: ['Em análise', 2], review: ['Em revisão', 3], published: ['Pronto', 4], cancelled: ['Cancelado', 0] } as const;

function nextStep(exam: PanelExam, today: string): { label: string; command: ExamCommand } | null {
  if (exam.stage === 'processing') return { label: 'Passar para revisão', command: { kind: 'stage', stage: 'review' } };
  if (exam.stage === 'requested' || exam.stage === 'waiting') return { label: 'Marcar como feito', command: { kind: 'perform', date: today } };
  return null;
}

const viewKey = 'fluy-exams-view';
type View = 'board' | 'list' | 'published';

export function ExamsHome({ organization, onSignedOut }: { organization: Organization; onSignedOut: () => void }) {
  const [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState('');
  const [notice, setNoticeText] = useState('');
  const [suggested, setSuggested] = useState<Contact>();
  const [contact, setContact] = useState<Contact>();
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [onlyMine, setOnlyMine] = useState(true);
  const [view, setView] = useState<View>(() => (localStorage.getItem(viewKey) === 'list' ? 'list' : 'board'));
  const [published, setPublished] = useState<PanelExam[]>();
  const [sending, setSending] = useState<PanelExam>();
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
        view === 'published' ? api<PanelExam[]>('GET', '/api/exams/published', undefined, organization.id) : undefined,
      ]);
      setPanel(current);
      if (sent) setPublished(sent);
      setError('');
    } catch (failure) {
      failed(failure);
    }
  }, [organization.id, view, failed]);
  useEffect(() => {
    void load();
    // Quem deixa a tela aberta o dia todo vê os prazos atualizados ao voltar para ela.
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  function show(next: View) {
    setView(next);
    // Ao voltar outro dia, a tela abre nos exames em andamento.
    if (next !== 'published') localStorage.setItem(viewKey, next);
  }
  /** Aviso no topo, com a opção de avisar o tutor quando fizer sentido. */
  function setNotice(message: string, next?: Contact) {
    setNoticeText(message);
    setSuggested(next);
  }
  function finished(message: string, next?: Contact) {
    setSending(undefined);
    setOpened(undefined);
    setNotice(message, next);
    void load();
  }

  async function advance(exam: PanelExam, command: ExamCommand) {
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

  const isDoctor = panel.professionals.some((item) => item.mine);
  const inScope = (exam: PanelExam) => (!isDoctor || !onlyMine || exam.mine) && (!unitId || exam.unitId === unitId);
  const scoped = panel.exams.filter(inScope);
  const board = view === 'board';
  const visible = (view === 'published' ? published ?? [] : scoped).filter((exam) => inScope(exam) && matches(exam, search));
  const row = (exam: PanelExam) => {
    const [label, step] = steps[exam.stage];
    const next = can('exams.manage') ? nextStep(exam, panel.today) : null;
    const ready = can('exams.publish') && (exam.stage === 'processing' || exam.stage === 'review');
    return (
      <li key={exam.id}>
        <div className="pet"><strong>{exam.pet}</strong><span>{exam.type}{organization.units.length > 1 && !unitId && `, ${exam.unit}`}</span>{exam.performedOn && <span>Feito em {shortDate(exam.performedOn)} por {exam.performer}</span>}</div>
        <div className="tutor">{exam.tutor && <b>{exam.tutor}</b>}<span>{formatPhone(exam.phone)}</span></div>
        <div className="step">{label}<span className="bar" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= step ? 'done' : ''} />)}</span></div>
        {exam.publishedAt
          ? <div className="due"><strong>Publicado</strong><span>em {new Date(exam.publishedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span></div>
          : <div className="due"><strong>{dueText(exam.dueOn, panel.today)}</strong><span>{exam.dueOn ? `Prazo ${shortDate(exam.dueOn)}` : `Com ${exam.responsible}`}</span>{exam.performer && exam.performer !== exam.responsible && <span>Envio por {exam.responsible}</span>}</div>}
        <div className="action">
          {ready && <button className="primary" onClick={() => { setNotice(''); setSending(exam); }} aria-label={`Enviar resultado: ${exam.type} de ${exam.pet}`}>Enviar resultado</button>}
          {exam.reportId && <button className="secondary" onClick={() => { setNotice(''); setOpened(exam); }} aria-label={`Ver resultado: ${exam.type} de ${exam.pet}`}>Ver resultado</button>}
          {next && <button className="secondary" disabled={busy === exam.id} onClick={() => advance(exam, next.command)} aria-label={`${next.label}: ${exam.type} de ${exam.pet}`}>{next.label}</button>}
          {!exam.reportId && can('core.links') && <button className="link" onClick={() => setContact({ examId: exam.id, phone: exam.phone, ready: false })} aria-label={`Avisar tutor: ${exam.type} de ${exam.pet}`}>Avisar tutor</button>}
        </div>
      </li>
    );
  };
  const pending = scoped.filter((exam) => ['late', 'today'].includes(urgency(exam, panel.today))).length;

  return (
    <>
      <div className="heading">
        <div>
          <p className="muted">{greeting(organization.person, panel.today)}</p>
          <h1>{pending === 0 ? 'Nenhum resultado para enviar hoje' : pending === 1 ? '1 resultado para enviar hoje' : `${pending} resultados para enviar hoje`}</h1>
        </div>
        {can('exams.register') && organization.units.length > 0 && <button className="primary large" onClick={() => { setNotice(''); setRegistering(true); }}>Registrar exame</button>}
      </div>
      <div className="filters">
        <label className="search">Buscar<input type="search" placeholder="Pet, tutor ou celular" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {organization.units.length > 1 && (
          <label className="unit">Unidade
            <select value={unitId} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Todas</option>
              {organization.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          </label>
        )}
        {isDoctor && (
          <div className="chips" role="group" aria-label="Quais exames mostrar">
            <button aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>Meus exames</button>
            <button aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>Todos</button>
          </div>
        )}
        <div className="chips" role="group" aria-label="Como mostrar">
          <button aria-pressed={board} onClick={() => show('board')}>Quadro</button>
          <button aria-pressed={view === 'list'} onClick={() => show('list')}>Lista</button>
          <button aria-pressed={view === 'published'} onClick={() => show('published')}>Publicados</button>
        </div>
      </div>
      <div role="status">{notice && <div className="notice"><p>{notice}</p>{suggested && can('core.links') && <button className="primary" onClick={() => setContact(suggested)}>Avisar tutor</button>}</div>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {!visible.length && <p className="empty">{search ? 'Nenhum exame encontrado.' : view === 'published' ? (published ? 'Nenhum resultado publicado.' : 'Carregando') : 'Nenhum exame em andamento.'}</p>}
      <div className={board ? 'board' : 'list'}>
        {view === 'published' && visible.length > 0 && <section className="group"><h2>Publicados<span className="count">{visible.length}</span></h2><ul>{visible.map((exam) => row(exam))}</ul></section>}
        {view !== 'published' && groups.map(([kind, title]) => {
          const exams = visible.filter((exam) => urgency(exam, panel.today) === kind);
          // O quadro mantém as colunas no lugar mesmo vazias; a lista só mostra o que tem exame.
          return (board || exams.length > 0) && (
            <section key={kind} className={`group ${kind}`}>
              <h2>{title}<span className="count">{exams.length}</span></h2>
              {exams.length > 0 ? <ul>{exams.map((exam) => row(exam))}</ul> : <p className="muted">Nenhum exame</p>}
            </section>
          );
        })}
      </div>
      {opened && (
        <PublishedResult organization={organization} exam={opened} onSignedOut={onSignedOut} onClose={() => setOpened(undefined)} onDone={finished}
          onReplace={() => { setSending(opened); setOpened(undefined); }}
          onLink={() => { setContact({ examId: opened.id, phone: opened.phone, ready: true }); setOpened(undefined); }} />
      )}
      {sending && <SendResult organization={organization} exam={sending} onSignedOut={onSignedOut} onClose={() => setSending(undefined)}
        onDone={(message) => finished(message, { examId: sending.id, phone: sending.phone, ready: true })} />}
      {contact && <LinkDialog organization={organization} contact={contact} onSignedOut={onSignedOut} onClose={() => setContact(undefined)}
        onPhoneChanged={(changed) => { setContact(changed); setSuggested(undefined); void load(); }} />}
      {registering && (
        <RegisterExam organization={organization} panel={panel} unitId={unitId} onSignedOut={onSignedOut} onClose={() => setRegistering(false)}
          onRegistered={(message, next) => { setRegistering(false); finished(message, next); }} />
      )}
    </>
  );
}
