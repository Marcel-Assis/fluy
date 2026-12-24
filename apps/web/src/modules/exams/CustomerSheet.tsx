import type { CustomerFile, Organization, PanelExam } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { MessageCircle, NotebookPen, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { EditDialog } from '../../EditDialog.tsx';
import { PhoneInput } from '../../PhoneInput.tsx';
import type { Conversation } from './ContactDialog.tsx';
import { dayOf, dueText, scheduleText, shortDate } from './format.ts';
import type { Contact } from './LinkDialog.tsx';
import { contactText } from './Reception.tsx';
import { Situation } from './Situation.tsx';

/** O que responder ao tutor sobre um exame. */
function answer(exam: PanelExam, today: string): string {
  if (exam.stage === 'cancelled') return '';
  if (exam.publishedAt && !exam.reportPending) return `Pronto em ${dayOf(exam.publishedAt)}. ${exam.seenAt ? `O tutor abriu em ${dayOf(exam.seenAt)}.`  : 'O tutor ainda não abriu.'}`;
  if (!exam.dueOn) return `${scheduleText(exam.scheduledOn, today).replace(/[^?]$/, '$&.')} Responsável: ${exam.responsible}.`;
  return `${exam.reportPending ? 'As imagens já estão no site; falta o laudo. ' : ''}${exam.dueOn < today ? `Era para ${shortDate(exam.dueOn)}. ${dueText(exam.dueOn, today)}` : `Previsto para ${shortDate(exam.dueOn)}`}, com ${exam.responsible}.`;
}

/** Tudo de um tutor em uma tela, para responder na hora quem liga ou chega ao balcão. */
export function CustomerSheet({ organization, customerId, onSignedOut, onClose, onNotify, onNote, onChanged }: {
  organization: Organization; customerId: string; onSignedOut: () => void; onClose: () => void;
  onNotify: (contact: Contact) => void; onNote: (conversation: Conversation) => void; onChanged: (message: string) => void;
}) {
  const [file, setFile] = useState<CustomerFile>();
  const [editing, setEditing] = useState<'name' | 'phone' | 'document'>();
  const [value, setValue] = useState('');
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

  if (file && editing) {
    return (
      <EditDialog key={editing} title={{ name: 'Nome do tutor', phone: 'WhatsApp do tutor', document: 'CPF do tutor' }[editing]} onSignedOut={onSignedOut} onClose={() => setEditing(undefined)} onSaved={() => onChanged({ name: 'Nome do tutor salvo.', phone: 'WhatsApp do tutor corrigido.', document: 'CPF do tutor salvo.' }[editing])}
        save={async () => {
          if (editing === 'name') return api('POST', '/api/exams/customer/name', { id: file.id, version: file.version, name: value.trim() }, organization.id);
          if (editing === 'document') {
            const document = normalizeCpf(value);
            if (!document) throw new Error('Confira o CPF: um dos números não bate.');
            return api('POST', '/api/customers/document', { id: file.id, document }, organization.id);
          }
          const phone = normalizePhone(value);
          if (!phone) throw new Error('Confira o celular: DDD e 9 números.');
          return api('POST', '/api/customers/phone', { id: file.id, phone }, organization.id);
        }}>
        {editing === 'name' && <label>Nome<input required maxLength={120} autoComplete="off" autoFocus value={value} onChange={(event) => setValue(event.target.value)} /></label>}
        {editing === 'phone' && <><label>WhatsApp correto<PhoneInput autoComplete="off" autoFocus value={value} onChange={setValue} /></label><p className="hint">Os acessos abertos com o número antigo param de funcionar.</p></>}
        {editing === 'document' && <><label>{file.hasDocument ? 'CPF correto' : 'CPF'}<input required inputMode="numeric" placeholder="000.000.000-00" autoComplete="off" autoFocus value={value} onChange={(event) => setValue(formatCpf(event.target.value))} /></label>
          <p className="hint">O tutor entra no site com o WhatsApp e o CPF.{file.hasDocument && ' Se o CPF mudar, os acessos abertos param de funcionar.'}</p></>}
      </EditDialog>
    );
  }
  const active = file?.exams.filter((exam) => exam.stage !== 'cancelled') ?? [];
  const ready = active.find((exam) => exam.publishedAt && !exam.seenAt) ?? active.find((exam) => exam.publishedAt);
  const about = ready ?? active[0];
  const pets = [...new Set(file?.exams.map((exam) => exam.pet))];
  return (
    <Dialog title={file ? file.name ?? `Tutor de ${pets.slice(0, 2).join(' e ')}` : 'Tutor'} dismiss="Fechar" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {!file ? !error && <p className="hint">Carregando</p> : (
        <>
          <div className="who"><a href={`tel:+55${file.phone}`}>{formatPhone(file.phone)}</a>
            {organization.permissions.includes('core.customers') && (
              <div className="edits">
                <button type="button" className="link" onClick={() => { setValue(file.name ?? ''); setEditing('name'); }}><Pencil />{file.name ? 'Corrigir nome' : 'Incluir nome'}</button>
                <button type="button" className="link" onClick={() => { setValue(''); setEditing('phone'); }}><Pencil />Corrigir número</button>
                <button type="button" className="link" onClick={() => { setValue(''); setEditing('document'); }}><Pencil />{file.hasDocument ? 'Corrigir CPF' : 'Incluir CPF'}</button>
              </div>
            )}
          </div>
          <p className="hint">{file.hasDocument ? 'O tutor entra no site com este WhatsApp e o CPF dele.' : 'Sem CPF cadastrado, o tutor não consegue entrar no site com o WhatsApp.'}</p>
          {about && organization.permissions.includes('core.links') && (
            <div className="buttons">
              <button type="button" className="primary" onClick={() => onNote({ examId: about.id, tutor: file.name, phone: file.phone })}><NotebookPen />Anotar contato</button>
              <button type="button" className="secondary" onClick={() => onNotify({ examId: about.id, phone: file.phone, ready: !!ready })}><MessageCircle />Enviar o link</button>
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
