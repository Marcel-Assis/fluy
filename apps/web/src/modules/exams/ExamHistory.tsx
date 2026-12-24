import type { ExamEvent, Organization, PanelExam } from '@fluy/contracts/api';
import { useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { shortDate } from './format.ts';

const labels: Record<string, string> = {
  registered: 'Registrou o exame', perform: 'Marcou como feito', perform_undone: 'Desfez “Já foi feito”', schedule: 'Mudou a data marcada', reschedule: 'Mudou o prazo',
  assign: 'Passou para outra pessoa', correct: 'Corrigiu o exame', cancel: 'Cancelou o exame', note: 'Mudou a anotação',
  published: 'Enviou o resultado', report_replaced: 'Substituiu o resultado', report_withdrawn: 'Retirou o resultado', notified: 'Avisou o tutor',
};
const moment = (at: string) => new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Quem fez o quê neste exame. Só busca quando a pessoa abre. */
export function ExamHistory({ organization, exam, onSignedOut }: { organization: Organization; exam: PanelExam; onSignedOut: () => void }) {
  const [events, setEvents] = useState<ExamEvent[]>();
  const [error, setError] = useState('');
  async function load() {
    setError('');
    try {
      setEvents(await api<ExamEvent[]>('GET', `/api/exams/history?id=${exam.id}`, undefined, organization.id));
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    }
  }
  return (
    <details onToggle={(event) => { if (event.currentTarget.open && !events) void load(); }}>
      <summary>Histórico do exame</summary>
      {error ? <p className="error" role="alert">{error}</p> : !events ? <p className="hint">Carregando</p> : (
        <ol className="history">
          {events.map((event, index) => (
            <li key={index}>
              <strong>{event.pending ? 'Enviou as imagens, sem o laudo' : labels[event.action] ?? 'Mudou o exame'}{event.due_on && `, prazo ${shortDate(event.due_on)}`}</strong>
              <span>{event.person}, {moment(event.at)}</span>
              {event.reason && <span>Motivo: {event.reason}</span>}
              {event.note && <span>Anotação: {event.note}</span>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
