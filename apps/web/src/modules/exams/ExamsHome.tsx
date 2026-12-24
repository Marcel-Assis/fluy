import type { ExamCommand, ExamSearch, Organization, Panel, PanelExam, Reception as ReceptionData } from '@fluy/contracts/api';
import { urgency, type Urgency } from '@fluy/contracts/exams';
import { formatPhone } from '@fluy/contracts/phone';
import { BellRing, CalendarDays, Check, CircleAlert, CircleCheck, ClipboardList, Clock, ConciergeBell, Eye, Hourglass, MessageCircle, Pencil, Plus, Search, Undo2, Upload, X, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { ChangeExam, type Change } from './ChangeExam.tsx';
import { ChaseDialog } from './ChaseDialog.tsx';
import { ContactDialog, type Conversation } from './ContactDialog.tsx';
import { CustomerSheet } from './CustomerSheet.tsx';
import { dayOf, dueText, greeting, scheduleText, shortDate } from './format.ts';
import { FirstSteps } from './FirstSteps.tsx';
import { LinkDialog, type Contact } from './LinkDialog.tsx';
import { Reception, receptionTitle } from './Reception.tsx';
import type { ChaseTask } from './reception.ts';
import { RegisterExam } from './RegisterExam.tsx';
import { PublishedResult, SendResult } from './ResultDialog.tsx';
import { Situation } from './Situation.tsx';

const groups: [Urgency, string, LucideIcon][] = [['late', 'Atrasados', CircleAlert], ['today', 'Hoje', Clock], ['published', 'Falta avisar o tutor', BellRing], ['on_time', 'Próximos', CalendarDays], ['waiting', 'A fazer', ClipboardList]];
/** Quantos exames cada grupo mostra antes de “Ver todos”. Atrasados e os de hoje aparecem sempre inteiros. */
const groupSize = 5;

/** O que oferecer junto do aviso: falar com o tutor ou desfazer. */
export interface Next { contact?: Contact; undo?: { id: string; version: number; pet: string } }

/** Grupo de exames que começa curto. */
function Rows({ exams, whole = false, row }: { exams: PanelExam[]; whole?: boolean; row: (exam: PanelExam) => ReactNode }) {
  const [all, setAll] = useState(false);
  // Esconder um só não economiza espaço: o botão ocuparia o lugar dele.
  const short = !whole && exams.length > groupSize + 1;
  return (
    <>
      <ul>{(short && !all ? exams.slice(0, groupSize) : exams).map(row)}</ul>
      {short && <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver todos os ${exams.length}`}</button>}
    </>
  );
}

export function ExamsHome({ organization, onSignedOut, onConfigure }: { organization: Organization; onSignedOut: () => void; onConfigure: (tab: 'people' | 'exams') => void }) {
  const [panel, setPanel] = useState<Panel>();
  // `error` é de leitura e some na próxima que der certo. `refused` é de uma ação e fica até a pessoa fechar ou agir de novo.
  const [error, setError] = useState('');
  const [refused, setRefused] = useState('');
  const [notice, setNoticeText] = useState('');
  const [suggested, setSuggested] = useState<Next>();
  const [contact, setContact] = useState<Contact>();
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [person, setPerson] = useState<string>();
  const [found, setFound] = useState<ExamSearch & { term: string }>();
  const [loads, setLoads] = useState(0);
  const [chosen, setChosen] = useState<'reception' | 'progress' | 'published'>();
  const [reception, setReception] = useState<ReceptionData>();
  const [customerId, setCustomerId] = useState('');
  const [conversation, setConversation] = useState<Conversation>();
  const [chasing, setChasing] = useState<ChaseTask>();
  const [published, setPublished] = useState<PanelExam[]>();
  const [sending, setSending] = useState<PanelExam>();
  const [changing, setChanging] = useState<{ exam: PanelExam; start: Change }>();
  const [opened, setOpened] = useState<PanelExam>();
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState('');
  const can = (permission: string) => organization.permissions.includes(permission);
  const desk = can('exams.view_all') && can('core.links');
  // Quem não faz exames nem administra é da recepção, e começa pela visão dela.
  const view = chosen ?? (desk && !can('core.manage') && panel && !panel.professionals.some((item) => item.mine) ? 'reception' : 'progress');
  const showPublished = view === 'published';

  const failed = useCallback((failure: unknown, show = setError) => {
    if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
    else show(messageOf(failure));
  }, [onSignedOut]);
  const load = useCallback(async () => {
    try {
      const [current, sent] = await Promise.all([
        api<Panel>('GET', '/api/exams', undefined, organization.id),
        showPublished ? api<PanelExam[]>('GET', '/api/exams/published', undefined, organization.id) : undefined,
      ]);
      setPanel(current);
      setLoads((count) => count + 1);
      if (sent) setPublished(sent);
      setError('');
    } catch (failure) {
      failed(failure);
    }
  // A organização muda de objeto quando a pessoa entra de novo, e a lista se atualiza.
  }, [organization, showPublished, failed]);
  useEffect(() => {
    void load();
    // Quem deixa a tela aberta o dia todo vê os prazos atualizados ao voltar para ela.
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  const receiving = view === 'reception';
  useEffect(() => {
    if (!receiving) return;
    let current = true;
    api<ReceptionData>('GET', '/api/exams/reception', undefined, organization.id).then((data) => { if (current) setReception(data); }, (failure) => { if (current) failed(failure); });
    return () => { current = false; };
  // `loads` muda a cada atualização da lista, e as duas andam juntas.
  }, [receiving, organization, failed, loads]);

  const term = search.trim();
  const searching = term.length >= 2;
  useEffect(() => {
    if (!searching) return;
    let current = true;
    const timer = setTimeout(() => {
      api<ExamSearch>('POST', '/api/exams/search', { term }, organization.id).then((result) => {
        if (current) { setFound({ ...result, term }); setError(''); }
      }, (failure) => { if (current) failed(failure); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [term, searching, organization, failed, loads]);

  /** Aviso sempre à vista, com o próximo passo quando houver. */
  function setNotice(message: string, next?: Next) {
    setNoticeText(message);
    setRefused('');
    setSuggested(next);
  }
  function finished(message: string, next?: Next) {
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
      const { version } = await api<{ version: number }>('POST', '/api/exams/change', { id: exam.id, version: exam.version, command }, organization.id);
      setNotice(`Exame de ${exam.pet} marcado como feito.`, { undo: { id: exam.id, version, pet: exam.pet } });
      await load();
    } catch (failure) {
      // Recarrega antes de avisar, para a pessoa já ver o que mudou.
      if (failure instanceof ApiError && failure.code === 'stale') await load();
      failed(failure, setRefused);
    } finally {
      setBusy('');
    }
  }

  async function undo({ id, version, pet }: NonNullable<Next['undo']>) {
    setBusy(id);
    setNotice('');
    try {
      await api('POST', '/api/exams/undo', { id, version }, organization.id);
      setNotice(`Exame de ${pet} de volta em “A fazer”.`);
      await load();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code !== 'signed_out') await load();
      failed(failure, setRefused);
    } finally {
      setBusy('');
    }
  }

  if (!can('exams.view')) return <p>Sua conta não tem acesso à central de exames. Fale com a administração da clínica.</p>;
  if (!organization.units.length) return <p>Sua conta ainda não foi ligada a uma unidade. Fale com a administração da clínica.</p>;
  if (!panel) return error ? <><p className="error" role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>;

  // Quem não vê os exames dos colegas não precisa do filtro. Médico que vê todos começa pelos próprios.
  const people = can('exams.view_all') ? [...panel.professionals.map((item) => ({ key: `professional:${item.id}`, name: item.mine ? `${item.name} (você)` : item.name })), ...panel.laboratories.map((item) => ({ key: `laboratory:${item.id}`, name: item.name }))] : [];
  const mine = panel.professionals.find((item) => item.mine);
  const canFilterPerson = people.length > 1;
  const personKey = canFilterPerson ? person ?? (mine ? `professional:${mine.id}` : '') : '';
  const inScope = (exam: PanelExam) => (!personKey || exam.responsibleKey === personKey) && (!unitId || exam.unitId === unitId);
  // Sem permissão para avisar, o grupo “Falta avisar” não ajudaria.
  const scoped = panel.exams.filter((exam) => inScope(exam) && (exam.stage !== 'published' || can('core.links')));
  const visible = (showPublished ? published ?? [] : scoped).filter(inScope);
  // Enquanto a resposta não chega, o resultado anterior continua na tela.
  const results = searching ? found : undefined;
  const filtered = !!(unitId || personKey);
  // Só para quem administra, até sair o primeiro exame.
  const starting = can('core.manage') && !panel.exams.length && (!panel.types.length || !people.length || panel.types.every((type) => !type.uses));
  const change = (exam: PanelExam, start: Change) => { setNotice(''); setChanging({ exam, start }); };
  const row = (exam: PanelExam) => {
    return (
      <li key={exam.id}>
        <div className="pet">{searching && <Situation exam={exam} today={panel.today} />}<strong>{exam.pet}</strong><span>{exam.type}{organization.units.length > 1 && (searching || !unitId) && `, ${exam.unit}`}</span>{exam.performedOn && <span>Feito em {shortDate(exam.performedOn)} por {exam.performer}</span>}</div>
        <div className="tutor"><button className="name" onClick={() => { setNotice(''); setCustomerId(exam.customerId); }}>{exam.tutor ?? formatPhone(exam.phone)}</button>{exam.tutor && <span>{formatPhone(exam.phone)}</span>}</div>
        {exam.publishedAt
          ? <div className="due"><strong>{exam.seenAt ? `Tutor abriu em ${dayOf(exam.seenAt)}` : exam.notifiedAt ? `Avisado em ${dayOf(exam.notifiedAt)}` : 'Tutor não avisado'}</strong><span>Enviado em {dayOf(exam.publishedAt)}</span></div>
          : exam.stage === 'cancelled' ? <div className="due" />
          : <div className="due"><strong>{exam.dueOn ? dueText(exam.dueOn, panel.today) : scheduleText(exam.scheduledOn, panel.today)}</strong><span>{exam.dueOn ? `Prazo ${shortDate(exam.dueOn)}` : `${exam.scheduledOn && exam.scheduledOn < panel.today ? `Marcado para ${shortDate(exam.scheduledOn)}, com` : 'Com'} ${exam.responsible}`}</span>{exam.performer && exam.performer !== exam.responsible && <span>Envio por {exam.responsible}</span>}</div>}
        <div className="action">
          {can('exams.publish') && exam.stage === 'processing' && <button className="primary" onClick={() => { setNotice(''); setSending(exam); }} aria-label={`Enviar resultado: ${exam.type} de ${exam.pet}`}><Upload />Enviar resultado</button>}
          {exam.reportId && <button className="secondary" onClick={() => { setNotice(''); setOpened(exam); }} aria-label={`Ver resultado: ${exam.type} de ${exam.pet}`}><Eye />Ver resultado</button>}
          {can('exams.manage') && exam.stage === 'requested' && <button className="secondary" disabled={busy === exam.id} onClick={() => exam.scheduledOn && exam.scheduledOn < panel.today ? change(exam, 'perform') : markDone(exam, panel.today)} aria-label={`Já foi feito: ${exam.type} de ${exam.pet}`}><Check />Já foi feito</button>}
          {can('exams.manage') && ['requested', 'processing'].includes(exam.stage) && <button className="link" onClick={() => change(exam, exam.stage === 'requested' ? 'schedule' : 'reschedule')} aria-label={`Alterar: ${exam.type} de ${exam.pet}`}><Pencil />Alterar</button>}
          {exam.reportId && !exam.notifiedAt && !exam.seenAt && can('core.links') && <button className="primary" onClick={() => setContact({ examId: exam.id, phone: exam.phone, ready: true })} aria-label={`Avisar tutor: ${exam.type} de ${exam.pet}`}><MessageCircle />Avisar tutor</button>}
          {['requested', 'processing'].includes(exam.stage) && can('core.links') && <button className="link" onClick={() => setContact({ examId: exam.id, phone: exam.phone, ready: false })} aria-label={`Avisar tutor: ${exam.type} de ${exam.pet}`}><MessageCircle />Avisar tutor</button>}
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
          <h1>{receiving ? (reception ? receptionTitle(reception, unitId) : 'Recepção') : pending === 0 ? 'Nenhum resultado para enviar hoje' : pending === 1 ? '1 resultado para enviar hoje' : `${pending} resultados para enviar hoje`}</h1>
        </div>
        {can('exams.register') && organization.units.length > 0 && <button className="primary large" onClick={() => { setNotice(''); setRegistering(true); }}><Plus />Registrar exame</button>}
      </div>
      {starting && <FirstSteps panel={panel} onConfigure={onConfigure} />}
      <div className="filters">
        <label className="search">Buscar<span className="with-icon"><Search /><input type="search" placeholder="Pet, tutor ou celular" value={search} onChange={(event) => setSearch(event.target.value)} /></span></label>
        {organization.units.length > 1 && (
          <label className="unit">Unidade
            <select value={unitId} disabled={searching} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Todas</option>
              {organization.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          </label>
        )}
        {canFilterPerson && !receiving && (
          <label className="unit">{panel.laboratories.length ? 'Médico ou laboratório' : 'Médico'}
            <select value={personKey} disabled={searching} onChange={(event) => setPerson(event.target.value)}>
              <option value="">Todos</option>
              {people.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
            </select>
          </label>
        )}
        <div className="chips" role="group" aria-label="Situação dos exames">
          {desk && <button aria-pressed={!searching && receiving} disabled={searching} onClick={() => setChosen('reception')}><ConciergeBell />Recepção</button>}
          <button aria-pressed={!searching && view === 'progress'} disabled={searching} onClick={() => setChosen('progress')}><Hourglass />Em andamento</button>
          <button aria-pressed={!searching && showPublished} disabled={searching} onClick={() => setChosen('published')}><CircleCheck />Enviados</button>
        </div>
      </div>
      <div className="floating">
        <div role="status">
          {notice && (
            <div className="notice">
              <p><CircleCheck />{notice}</p>
              <div>
                {suggested?.contact && can('core.links') && <button className="primary" onClick={() => setContact(suggested.contact)}><MessageCircle />Avisar tutor</button>}
                {suggested?.undo && <button className="primary" onClick={() => undo(suggested.undo!)}><Undo2 />Desfazer</button>}
                <button className="link" aria-label="Fechar aviso" onClick={() => setNotice('')}><X /></button>
              </div>
            </div>
          )}
        </div>
        {(refused || error) && (
          <div className="notice error" role="alert">
            <p><CircleAlert />{refused || error}</p>
            <div><button className="link" aria-label="Fechar erro" onClick={() => { setRefused(''); setError(''); }}><X /></button></div>
          </div>
        )}
      </div>
      {searching && (
        <section className="group" aria-label="Resultado da busca">
          <p className="muted" role="status">{!results ? 'Buscando' : results.exams.length ? `${results.more ? `Os primeiros ${results.exams.length} exames encontrados. Para achar outro, escreva mais.` : results.exams.length === 1 ? '1 exame encontrado, em qualquer situação.' : `${results.exams.length} exames encontrados, em qualquer situação.`}` : `Nenhum exame encontrado para “${results.term}”.`}</p>
          {results && <ul>{results.exams.map(row)}</ul>}
        </section>
      )}
      {!searching && receiving && (reception
        ? <Reception data={reception} unitId={unitId} canPublish={can('exams.publish')} onOpen={(id) => { setNotice(''); setCustomerId(id); }} onNotify={(next) => { setNotice(''); setContact(next); }}
            onNote={(next) => { setNotice(''); setConversation(next); }} onChase={(task) => { setNotice(''); setChasing(task); }} />
        : !error && <p className="muted">Carregando</p>)}
      {!searching && !receiving && !visible.length && !starting && (
        <div className="empty">
          <p>{showPublished && !published ? 'Carregando' : filtered ? 'Nenhum exame com estes filtros.' : showPublished ? 'Os resultados enviados aparecem aqui.' : `Nenhum exame em andamento.${can('exams.register') ? ' Quando fizer o próximo, toque em “Registrar exame”.' : ''}`}</p>
          {filtered && <button className="link" onClick={() => { setUnitId(''); setPerson(''); }}>Limpar filtros</button>}
        </div>
      )}
      {searching || receiving ? null : showPublished ? visible.length > 0 && (
        <section className="group">
          {published!.length === 100 && <p className="muted">Os 100 resultados mais recentes. Para ver outros, use a busca.</p>}
          <Rows key={`${personKey}:${unitId}`} exams={visible} row={row} />
        </section>
      ) : groups.map(([kind, title, Icon]) => {
        const exams = visible.filter((exam) => urgency(exam, panel.today) === kind);
        return exams.length > 0 && <section key={kind} className={`group ${kind}`}><h2><Icon />{title}<span>{exams.length}</span></h2><Rows key={`${personKey}:${unitId}`} exams={exams} whole={kind === 'late' || kind === 'today'} row={row} /></section>;
      })}
      {customerId && <CustomerSheet organization={organization} customerId={customerId} onSignedOut={onSignedOut} onClose={() => setCustomerId('')}
        onNotify={(next) => { setCustomerId(''); setContact(next); }} onNote={(next) => { setCustomerId(''); setConversation(next); }}
        onRenamed={() => { setCustomerId(''); finished('Nome do tutor salvo.'); }} />}
      {conversation && <ContactDialog organization={organization} today={panel.today} conversation={conversation} onSignedOut={onSignedOut} onClose={() => setConversation(undefined)}
        onDone={(message) => { setConversation(undefined); finished(message); }} />}
      {chasing && <ChaseDialog organization={organization} today={panel.today} task={chasing} onSignedOut={onSignedOut} onClose={() => setChasing(undefined)}
        onDone={(message) => { setChasing(undefined); finished(message); }} />}
      {opened && (
        <PublishedResult organization={organization} exam={opened} onSignedOut={onSignedOut} onClose={() => setOpened(undefined)} onDone={finished}
          onReplace={() => { setSending(opened); setOpened(undefined); }}
          onLink={() => { setContact({ examId: opened.id, phone: opened.phone, ready: true }); setOpened(undefined); }} />
      )}
      {sending && <SendResult organization={organization} exam={sending} onSignedOut={onSignedOut} onClose={() => setSending(undefined)}
        onDone={(message) => finished(message, { contact: { examId: sending.id, phone: sending.phone, ready: true } })} />}
      {changing && <ChangeExam organization={organization} panel={panel} exam={changing.exam} start={changing.start} onSignedOut={onSignedOut} onClose={() => setChanging(undefined)} onDone={finished} />}
      {contact && <LinkDialog organization={organization} contact={contact} onSignedOut={onSignedOut} onClose={() => setContact(undefined)}
        onNotified={() => { setContact(undefined); finished('Tutor avisado.'); }}
        onPhoneChanged={(changed) => { setContact(changed); setSuggested(undefined); void load(); }} />}
      {registering && (
        <RegisterExam organization={organization} panel={panel} unitId={unitId} onSignedOut={onSignedOut} onClose={() => setRegistering(false)}
          onRegistered={(message, next) => { setRegistering(false); finished(message, { contact: next }); }} />
      )}
    </>
  );
}
