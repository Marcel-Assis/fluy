import type { CustomerFile, Organization, PanelExam } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { MessageCircle, NotebookPen, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { EditDialog } from '../../EditDialog.tsx';
import type { Conversation } from './ContactDialog.tsx';
import { dayOf, dueText, scheduleText, shortDate } from './format.ts';
import type { Contact } from './LinkDialog.tsx';
import { contactText } from './Reception.tsx';
import { Situation } from './Situation.tsx';

/** O que responder ao tutor sobre um exame. */
function answer(exam: PanelExam, today: string): string {
  if (exam.stage === 'cancelled') return '';
  if (exam.publishedAt) return `Pronto em ${dayOf(exam.publishedAt)}. ${exam.seenAt ? `O tutor abriu em ${dayOf(exam.seenAt)}.` : exam.notifiedAt ? `Avisado em ${dayOf(exam.notifiedAt)}, ainda não abriu.` : 'O tutor ainda não foi avisado.'}`;
  if (!exam.dueOn) return `${scheduleText(exam.scheduledOn, today)}, com ${exam.responsible}.`;
  return `${exam.dueOn < today ? `Era para ${shortDate(exam.dueOn)}. ${dueText(exam.dueOn, today)}` : `Previsto para ${shortDate(exam.dueOn)}`}, com ${exam.responsible}.`;
}

/** Tudo de um tutor em uma tela, para responder na hora quem liga ou chega ao balcão. */
export function CustomerSheet({ organization, customerId, onSignedOut, onClose, onNotify, onNote, onRenamed }: {
  organization: Organization; customerId: string; onSignedOut: () => void; onClose: () => void;
  onNotify: (contact: Contact) => void; onNote: (conversation: Conversation) => void; onRenamed: () => void;
}) {
  const [file, setFile] = useState<CustomerFile>();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    api<CustomerFile>('POST', '/api/exams/customer', { id: customerId }, organization.id).then((loaded) => {
      if (!current) return;
      setFile(loaded);
      setError('');
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [customerId, organization, onSignedOut]);

  if (file && naming) {
    return (
      <EditDialog title="Nome do tutor" onSignedOut={onSignedOut} onClose={() => setNaming(false)} onSaved={onRenamed}
        save={() => api('POST', '/api/exams/customer/name', { id: file.id, version: file.version, name: name.trim() }, organization.id)}>
        <label>Nome<input required maxLength={120} autoComplete="off" autoFocus value={name} onChange={(event) => setName(event.target.value)} /></label>
      </EditDialog>
    );
  }
  const active = file?.exams.filter((exam) => exam.stage !== 'cancelled') ?? [];
  const ready = active.find((exam) => exam.publishedAt && !exam.seenAt) ?? active.find((exam) => exam.publishedAt);
  const about = ready ?? active[0];
  const pets = [...new Set(file?.exams.map((exam) => exam.pet))];
  return (
    <Dialog title={file ? file.name ?? 'Tutor sem nome' : 'Tutor'} dismiss="Fechar" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {!file ? !error && <p className="hint">Carregando</p> : (
        <>
          <div className="who"><a href={`tel:+55${file.phone}`}>{formatPhone(file.phone)}</a>
            {organization.permissions.includes('core.customers') && <button type="button" className="link" onClick={() => { setName(file.name ?? ''); setNaming(true); }}><Pencil />{file.name ? 'Corrigir nome' : 'Incluir nome'}</button>}
          </div>
          {about && organization.permissions.includes('core.links') && (
            <div className="buttons">
              <button type="button" className="primary" onClick={() => onNotify({ examId: about.id, phone: file.phone, ready: !!ready })}><MessageCircle />Enviar o link</button>
              <button type="button" className="secondary" onClick={() => onNote({ examId: about.id, tutor: file.name, phone: file.phone, ready: !!ready })}><NotebookPen />Anotar contato</button>
            </div>
          )}
          {pets.map((pet) => (
            <section key={pet} className="sheet"><h2>{pet}</h2>
              <ul>{file.exams.filter((exam) => exam.pet === pet).map((exam) => (
                <li key={exam.id}><strong>{exam.type}</strong><Situation exam={exam} today={file.today} /><p>{answer(exam, file.today)}</p></li>
              ))}</ul>
            </section>
          ))}
          <section className="sheet"><h2>Contatos</h2>
            {file.contacts.length ? (
              <ul>{file.contacts.map((item) => (
                <li key={item.id}><strong>{contactText[item.kind]}</strong><span>{dayOf(item.at)}, por {item.by}</span>
                  {item.kind === 'chased' && <p>{file.exams.find((exam) => exam.id === item.examId)?.type}</p>}
                  {item.note && <p className="text">{item.note}</p>}{item.followUpOn && <p>Falar de novo em {shortDate(item.followUpOn)}</p>}</li>
              ))}</ul>
            ) : <p className="muted">Nenhum contato anotado.</p>}
          </section>
        </>
      )}
    </Dialog>
  );
}
