import type { Organization, PanelExam } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, download, messageOf } from '../../api.ts';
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] = useState<File>();
  const [preview, setPreview] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const replacing = exam.stage === 'published';

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    setChecked(false);
    setError('');
    if (!report) return setPreview('');
    const url = URL.createObjectURL(report);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [report]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!report) return setError('Escolha o laudo em PDF.');
    if (images.length > maxImages) return setError(`Escolha até ${maxImages} imagens.`);
    if (replacing && !reason.trim()) return setError('Informe o motivo da substituição.');
    if (!checked) return setError('Abra o laudo e confirme que ele é deste pet.');
    setError('');
    try {
      // Cada tentativa começa um laudo novo. O tutor só vê algo depois da publicação, então nada fica pela metade para ele.
      setProgress('Enviando o laudo');
      const { id } = await api<{ id: string }>('POST', `/api/exams/reports?exam=${exam.id}`, report, organization.id);
      for (const [index, image] of images.entries()) {
        setProgress(`Enviando a imagem ${index + 1} de ${images.length}`);
        await api('POST', `/api/exams/images?report=${id}`, image, organization.id);
      }
      setProgress('Publicando');
      await api('POST', '/api/exams/publish', { id: exam.id, version: exam.version, report: id, ...(replacing && { reason: reason.trim() }) }, organization.id);
      onDone(`Resultado de ${exam.pet} ${replacing ? 'substituído' : 'publicado'}.`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
      setProgress('');
    }
  }

  return (
    <dialog ref={dialog} className="register" aria-labelledby="send-title" onClose={onClose} onCancel={(event) => { if (progress) event.preventDefault(); }}>
      <form onSubmit={submit} noValidate>
        <button type="button" className="link" disabled={!!progress} onClick={() => dialog.current?.close()}>Cancelar</button>
        <h1 id="send-title">{replacing ? 'Substituir resultado' : 'Enviar resultado'}</h1>
        <Who exam={exam} />
        <fieldset disabled={!!progress}>
          <label>Laudo em PDF
            <input type="file" accept="application/pdf,.pdf" onChange={(event) => setReport(event.target.files?.[0])} />
          </label>
          {report && <p className="hint">{megabytes(report.size)}. <a href={preview} target="_blank" rel="noreferrer">Abrir para conferir</a></p>}
          <label>Imagens (opcional)
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { setImages([...event.target.files ?? []]); setChecked(false); }} />
          </label>
          {images.length > 0 && <p className="hint">{images.length === 1 ? '1 imagem escolhida' : `${images.length} imagens escolhidas`}, {megabytes(images.reduce((sum, image) => sum + image.size, 0))}</p>}
          {replacing && <label>Motivo da substituição<input value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} /></label>}
          {report && <label className="check"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />Conferi: o laudo e as imagens são de {exam.pet}</label>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <p role="status" className="hint">{progress}</p>
        <button className="primary large" disabled={!!progress}>{progress ? 'Enviando' : replacing ? 'Substituir resultado' : 'Publicar resultado'}</button>
      </form>
    </dialog>
  );
}

/** Mostra o que foi publicado e permite substituir ou retirar. */
export function PublishedResult({ organization, exam, onSignedOut, onClose, onDone, onReplace }: Props & { onReplace: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let current = true;
    const urls: string[] = [];
    const open = async (id: string) => {
      const url = URL.createObjectURL(await download(`/api/exams/files?id=${id}`, organization.id));
      if (current) urls.push(url);
      else URL.revokeObjectURL(url);
      return url;
    };
    void (async () => {
      try {
        const file = await open(exam.reportId!);
        if (current) setReport(file);
        for (const id of exam.imageIds) {
          if (!current) return;
          const image = await open(id);
          if (current) setImages((list) => [...list, image]);
        }
      } catch (failure) {
        if (!current) return;
        if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
        else setError(messageOf(failure));
      }
    })();
    return () => {
      current = false;
      setImages([]);
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [exam, organization.id, onSignedOut]);

  async function withdraw(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return setError('Informe o motivo.');
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/exams/withdraw', { id: exam.id, version: exam.version, reason: reason.trim() }, organization.id);
      onDone(`Resultado de ${exam.pet} retirado. O exame voltou para a revisão.`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="register" aria-labelledby="result-title" onClose={onClose}>
      <form onSubmit={withdraw} noValidate>
        <button type="button" className="link" onClick={() => dialog.current?.close()}>Fechar</button>
        <h1 id="result-title">Resultado publicado</h1>
        <Who exam={exam} />
        {report ? <a className="button secondary" href={report} target="_blank" rel="noreferrer">Abrir laudo</a> : !error && <p className="hint">Carregando o laudo</p>}
        {exam.imageIds.length > 0 && (
          <ul className="images" aria-label="Imagens do exame">
            {images.map((url, index) => <li key={url}><a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Imagem ${index + 1} de ${exam.imageIds.length}`} /></a></li>)}
          </ul>
        )}
        {withdrawing && <label>Motivo da retirada<input autoFocus value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        {organization.permissions.includes('exams.publish') && (withdrawing
          ? <div className="buttons"><button className="primary" disabled={busy}>{busy ? 'Retirando' : 'Retirar resultado'}</button><button type="button" className="secondary" onClick={() => { setWithdrawing(false); setError(''); }}>Voltar</button></div>
          : <div className="buttons"><button type="button" className="secondary" onClick={onReplace}>Substituir</button><button type="button" className="secondary" onClick={() => setWithdrawing(true)}>Retirar</button></div>)}
      </form>
    </dialog>
  );
}
