import type { Organization, PanelExam } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { FileText, MessageCircle, RefreshCw, Undo2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { useFields } from '../../fields.tsx';
import { useFiles } from './files.ts';
import { longDate } from './format.ts';

interface Props {
  organization: Organization;
  exam: PanelExam;
  onSignedOut: () => void;
  onClose: () => void;
  onDone: (message: string) => void;
}

const maxImages = 30;
const megabytes = (size: number) => `${Math.max(size / 1024 / 1024, 0.1).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

function Who({ exam }: { exam: PanelExam }) {
  return (
    <div className="who">
      <strong>{exam.pet}</strong>
      <span>{exam.type}{exam.performedOn && `, feito em ${longDate(exam.performedOn)}`}</span>
      <span>Tutor: {exam.tutor ? `${exam.tutor}, ` : ''}{formatPhone(exam.phone)}</span>
    </div>
  );
}

/** Envia o laudo e as imagens. Se já houver um laudo no ar, ele é substituído. */
export function SendResult({ organization, exam, onSignedOut, onClose, onDone }: Props) {
  const [report, setReport] = useState<File>();
  const [preview, setPreview] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const replacing = exam.stage === 'published';

  useEffect(() => {
    setChecked(false);
    setError('');
    if (!report) return setPreview('');
    const url = URL.createObjectURL(report);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [report]);

  const { form, refuse, mark, note } = useFields({
    report: !report && 'Escolha o laudo em PDF.',
    images: images.length > maxImages && `Escolha até ${maxImages} imagens.`,
    reason: replacing && !reason.trim() && 'Informe o motivo da substituição.',
    checked: !!report && !checked && 'Abra o laudo e confirme que ele é deste pet.',
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (refuse() || !report) return;
    setError('');
    try {
      // Cada tentativa começa um laudo novo. O tutor só vê algo depois do último passo, então nada fica pela metade para ele.
      setProgress('Enviando o laudo');
      const { id } = await api<{ id: string }>('POST', `/api/exams/reports?exam=${exam.id}`, report, organization.id);
      for (const [index, image] of images.entries()) {
        setProgress(`Enviando a imagem ${index + 1} de ${images.length}`);
        await api('POST', `/api/exams/images?report=${id}`, image, organization.id);
      }
      setProgress('Concluindo o envio');
      await api('POST', '/api/exams/publish', { id: exam.id, version: exam.version, report: id, ...(replacing && { reason: reason.trim() }) }, organization.id);
      onDone(`Resultado de ${exam.pet} ${replacing ? 'substituído' : 'enviado'}.`);
    } catch (failure) {
      setProgress('');
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
  }

  return (
    <Dialog title={replacing ? 'Substituir resultado' : 'Enviar resultado'} dirty={!!report || images.length > 0 || !!reason} busy={!!progress} question="Descartar este envio?" onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate>
        <Who exam={exam} />
        <fieldset disabled={!!progress}>
          <label>Laudo em PDF
            <input {...mark('report')} type="file" accept="application/pdf,.pdf" onChange={(event) => setReport(event.target.files?.[0])} />
            {note('report')}
          </label>
          {report && <p className="hint">{megabytes(report.size)}. <a href={preview} target="_blank" rel="noreferrer">Abrir para conferir</a></p>}
          <label>Imagens (opcional)
            <input {...mark('images')} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { setImages([...event.target.files ?? []]); setChecked(false); }} />
            {note('images')}
          </label>
          {images.length > 0 && <p className="hint">{images.length === 1 ? '1 imagem escolhida' : `${images.length} imagens escolhidas`}, {megabytes(images.reduce((sum, image) => sum + image.size, 0))}</p>}
          {replacing && <label>Motivo da substituição<input {...mark('reason')} value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} />{note('reason')}</label>}
          {report && <div><label className="check"><input {...mark('checked')} type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />Conferi: o laudo e as imagens são de {exam.pet}</label>{note('checked')}</div>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <p role="status" className="hint">{progress}</p>
        <button className="primary large" disabled={!!progress}><Upload />{progress ? 'Enviando' : replacing ? 'Substituir resultado' : 'Enviar resultado'}</button>
      </form>
    </Dialog>
  );
}

/** Mostra o que foi enviado e permite substituir ou retirar. */
export function PublishedResult({ organization, exam, onSignedOut, onClose, onDone, onReplace, onLink }: Props & { onReplace: () => void; onLink: () => void }) {
  const { report, images, error: failure } = useFiles('/api/exams/files', exam.reportId, exam.imageIds, onSignedOut, organization);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const { form, refuse, mark, note } = useFields({ reason: !reason.trim() && 'Informe o motivo da retirada.' });
  const [error, setError] = useState('');

  async function withdraw(event: FormEvent) {
    event.preventDefault();
    if (refuse()) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/withdraw', { id: exam.id, version: exam.version, reason: reason.trim() }, organization.id);
      onDone(`Resultado de ${exam.pet} retirado. O exame voltou para a lista em andamento.`);
    } catch (caught) {
      setBusy(false);
      if (caught instanceof ApiError && caught.code === 'signed_out') return onSignedOut();
      setError(messageOf(caught));
    }
  }

  return (
    <Dialog title="Resultado enviado" dismiss="Fechar" dirty={withdrawing && !!reason} busy={busy} onClose={onClose}>
      <form ref={form} onSubmit={withdraw} noValidate>
        <Who exam={exam} />
        {report ? <a className="button secondary" href={report} target="_blank" rel="noreferrer"><FileText />Abrir laudo</a> : !failure && <p className="hint">Carregando o laudo</p>}
        {exam.imageIds.length > 0 && (
          <ul className="images" aria-label="Imagens do exame">
            {images.map((url, index) => <li key={url}><a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Imagem ${index + 1} de ${exam.imageIds.length}`} /></a></li>)}
          </ul>
        )}
        {organization.permissions.includes('core.links') && !withdrawing && <button type="button" className="primary" onClick={onLink}><MessageCircle />Avisar tutor</button>}
        {withdrawing && <label>Motivo da retirada<input {...mark('reason')} autoFocus value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} />{note('reason')}</label>}
        {(error || failure) && <p className="error" role="alert">{error || failure}</p>}
        {organization.permissions.includes('exams.publish') && (withdrawing
          ? <div className="buttons"><button className="primary" disabled={busy}>{busy ? 'Retirando' : 'Retirar resultado'}</button><button type="button" className="secondary" onClick={() => { setWithdrawing(false); setError(''); }}>Voltar</button></div>
          : <div className="buttons"><button type="button" className="secondary" onClick={onReplace}><RefreshCw />Substituir</button><button type="button" className="secondary" onClick={() => setWithdrawing(true)}><Undo2 />Retirar</button></div>)}
      </form>
    </Dialog>
  );
}
