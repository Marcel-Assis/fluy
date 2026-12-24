import type { CustomerData, CustomerFile, Organization, PanelExam } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { Download, KeyRound, MessageCircle, NotebookPen, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { EditDialog } from '../../EditDialog.tsx';
import { PhoneInput } from '../../PhoneInput.tsx';
import type { Conversation } from './ContactDialog.tsx';
import { customerDataText } from './customerData.ts';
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
  const [editing, setEditing] = useState<'name' | 'phone' | 'document' | 'password' | 'erase'>();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [sure, setSure] = useState(false);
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

  async function exportData(id: string) {
    setExporting(true);
    setError('');
    try {
      const data = await api<CustomerData>('POST', '/api/exams/customer/export', { id }, organization.id);
      const url = URL.createObjectURL(new Blob([customerDataText(data)], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'dados-do-tutor.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
    setExporting(false);
  }

  if (file && editing) {
    if (editing === 'erase') {
      return (
        <EditDialog title="Apagar os dados do tutor?" action="Apagar para sempre" danger onSignedOut={onSignedOut} onClose={() => setEditing(undefined)} onSaved={() => onChanged('Dados do tutor apagados.')}
          save={() => api('POST', '/api/exams/customer/erase', { id: file.id, reason: value.trim() }, organization.id)}>
          <p>Saem o cadastro, os pets, {file.exams.length === 1 ? 'o exame' : `os ${file.exams.length} exames`}, os laudos, as imagens e os acessos. Não dá para desfazer.</p>
          <p className="notice">A clínica precisa guardar o prontuário por pelo menos 5 anos depois do último atendimento. Se os laudos só existem aqui, baixe antes.</p>
          <label>Motivo<input required maxLength={240} placeholder="Ex.: pedido do tutor" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)} /></label>
          <p className="hint">Não escreva nomes: o motivo continua guardado.</p>
          <label className="check"><input type="checkbox" required checked={sure} onChange={(event) => setSure(event.target.checked)} /><span>A clínica já guardou o que precisa manter</span></label>
        </EditDialog>
      );
    }
    if (editing === 'password') {
      return (
        <EditDialog title="Liberar uma senha nova?" action="Liberar" changed onSignedOut={onSignedOut} onClose={() => setEditing(undefined)} onSaved={() => onChanged('Senha liberada. O tutor cria outra ao entrar com o CPF.')}
          save={() => api('POST', '/api/customers/password/reset', { id: file.id }, organization.id)}>
          <p>A senha atual e os acessos abertos param de funcionar. No próximo acesso, o tutor entra com o WhatsApp e o CPF e cria outra. Você não precisa enviar nada.</p>
          <p className="notice">Confirme antes que é o próprio tutor quem está pedindo.</p>
        </EditDialog>
      );
    }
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
          <p className="hint">O tutor usa o CPF no primeiro acesso ao site.{file.hasDocument && ' Se o CPF mudar, a senha dele e os acessos abertos param de funcionar.'}</p></>}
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
                {file.hasPassword && <button type="button" className="link" onClick={() => setEditing('password')}><KeyRound />Esqueceu a senha</button>}
              </div>
            )}
          </div>
          <p className="hint">{file.hasPassword ? 'O tutor já criou a senha dele e entra no site com ela.' : file.hasDocument ? 'No primeiro acesso, o tutor entra no site com este WhatsApp e o CPF dele, e cria uma senha.' : 'Sem CPF cadastrado, o tutor não consegue entrar no site com o WhatsApp.'}</p>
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
          {organization.permissions.includes('core.customers') && (
            <section className="sheet"><h2>Dados do tutor</h2>
              <p className="hint">Para quando ele pedir uma cópia ou a exclusão. Confirme antes que é ele mesmo. As anotações internas dos exames ficam fora da cópia.</p>
              <div className="edits">
                <button type="button" className="link" disabled={exporting} onClick={() => exportData(file.id)}><Download />{exporting ? 'Preparando' : 'Baixar cópia dos dados'}</button>
                {organization.permissions.includes('core.manage') && <button type="button" className="link danger" onClick={() => { setValue(''); setSure(false); setEditing('erase'); }}><Trash2 />Apagar dados</button>}
              </div>
            </section>
          )}
        </>
      )}
    </Dialog>
  );
}
