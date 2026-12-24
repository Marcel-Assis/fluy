import type { Organization, PanelExam } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';
import { FileText, ImagePlus, MessageCircle, RefreshCw, Undo2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, download, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { Check } from '../../EditDialog.tsx';
import { useFields } from '../../fields.tsx';
import { ExamHistory } from './ExamHistory.tsx';
import { useFiles } from './files.ts';
import { longDate, shortDate } from './format.ts';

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

/** Envia o laudo, as imagens ou os dois. Se já houver um resultado no ar, ele é substituído. */
export function SendResult({ organization, exam, others, usesImages, onSignedOut, onClose, onDone }: Props & {
  /** Outros exames do mesmo pet esperando resultado: o laboratório costuma mandar tudo em um PDF só. */
  others: PanelExam[];
  /** Este tipo de exame já teve imagens. Nos outros, o campo só aparece se a pessoa pedir. */
  usesImages: boolean;
}) {
  const replacing = exam.stage === 'published';
  // Só faltava o laudo: completar não é corrigir, então não pede motivo e já mantém as imagens.
  const completing = replacing && exam.reportPending;
  const [report, setReport] = useState<File>();
  const [preview, setPreview] = useState('');
  const [withImages, setWithImages] = useState(usesImages || exam.imageIds.length > 0);
  const [images, setImages] = useState<File[]>([]);
  const [keepReport, setKeepReport] = useState(false);
  const [keepImages, setKeepImages] = useState(completing);
  const [later, setLater] = useState<boolean>();
  const [also, setAlso] = useState<string[]>([]);
  const [message, setMessage] = useState(exam.message ?? '');
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  // Com mais de um exame, a nova tentativa continua de onde parou.
  const [sent, setSent] = useState<string[]>([]);

  useEffect(() => {
    setError('');
    if (!report) return setPreview('');
    const url = URL.createObjectURL(report);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [report]);
  // A conferência vale só para o que estava escolhido.
  useEffect(() => { setChecked(false); }, [report, images, keepReport, keepImages, also]);

  const keptImages = keepImages ? exam.imageIds : [];
  const total = images.length + keptImages.length;
  const withReport = !!report || keepReport;
  const imagesOnly = !withReport && total > 0;
  const targets = [exam, ...others.filter((item) => also.includes(item.id))];
  const { form, refuse, mark, note } = useFields({
    report: !withReport && !total && (withImages ? 'Escolha o laudo ou resultado em PDF, ou pelo menos uma imagem.' : 'Escolha o laudo ou resultado em PDF.'),
    images: total > maxImages && `Escolha até ${maxImages} imagens.`,
    later: imagesOnly && later === undefined && 'Diga se o laudo ainda vai ser enviado.',
    reason: replacing && !completing && !reason.trim() && 'Informe o motivo da substituição.',
    checked: (withReport || total > 0) && !checked && 'Confira os arquivos e confirme que são deste pet.',
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (refuse()) return;
    setError('');
    const done = [...sent];
    try {
      const file = report ?? (keepReport ? await download(`/api/exams/files?id=${exam.reportId}`, organization.id) : undefined);
      const kept: Blob[] = [];
      for (const id of keptImages) {
        setProgress('Preparando as imagens já enviadas');
        kept.push(await download(`/api/exams/files?id=${id}`, organization.id));
      }
      const pictures = [...kept, ...images];
      // Cada tentativa começa um resultado novo. O tutor só vê algo depois do último passo, então nada fica pela metade para ele.
      for (const target of targets.filter((item) => !done.includes(item.id))) {
        const where = targets.length > 1 ? `${target.type}: ` : '';
        setProgress(`${where}enviando`);
        const { id } = file ? await api<{ id: string }>('POST', `/api/exams/reports?exam=${target.id}`, file, organization.id)
          : await api<{ id: string }>('POST', '/api/exams/reports/images-only', { exam: target.id }, organization.id);
        for (const [index, image] of pictures.entries()) {
          setProgress(`${where}enviando a imagem ${index + 1} de ${pictures.length}`);
          await api('POST', `/api/exams/images?report=${id}`, image, organization.id);
        }
        setProgress(`${where}concluindo o envio`);
        await api('POST', '/api/exams/publish', {
          id: target.id, version: target.version, report: id, message: message.trim(), pending: imagesOnly && later === true,
          ...(replacing && { reason: completing ? (withReport ? 'Laudo acrescentado' : 'Imagens atualizadas') : reason.trim() }),
        }, organization.id);
        done.push(target.id);
        setSent([...done]);
      }
      onDone(imagesOnly && later ? `Imagens de ${exam.pet} enviadas. Falta o laudo.`
        : completing ? `Resultado de ${exam.pet} completo.`
          : targets.length > 1 ? `Resultado de ${targets.length} exames de ${exam.pet} enviado.` : `Resultado de ${exam.pet} ${replacing ? 'substituído' : 'enviado'}.`);
    } catch (failure) {
      setProgress('');
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      const names = targets.filter((item) => done.includes(item.id)).map((item) => item.type);
      setError(`${messageOf(failure)}${names.length ? ` Já foi enviado: ${names.join(', ')}. Tente de novo para enviar o que falta.` : ''}`);
    }
  }
  const action = completing ? 'Completar resultado' : replacing ? 'Substituir resultado' : imagesOnly && later ? 'Enviar imagens' : 'Enviar resultado';

  return (
    <Dialog title={completing ? 'Completar resultado' : replacing ? 'Substituir resultado' : 'Enviar resultado'} dirty={!!report || images.length > 0 || !!reason || also.length > 0 || message !== (exam.message ?? '')} busy={!!progress} question="Descartar este envio?" onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate>
        <Who exam={exam} />
        {/* Depois do primeiro exame enviado, o conjunto não muda mais: os outros recebem o mesmo. */}
        <fieldset disabled={!!progress || sent.length > 0}>
          <label>Laudo ou resultado em PDF
            <input {...mark('report')} type="file" accept="application/pdf,.pdf" onChange={(event) => { setReport(event.target.files?.[0]); setKeepReport(false); }} />
            {note('report')}
          </label>
          {report && <p className="hint">{megabytes(report.size)}. <a href={preview} target="_blank" rel="noreferrer">Abrir para conferir</a></p>}
          {replacing && exam.hasReport && !report && <Check checked={keepReport} onChange={setKeepReport}>Manter o laudo atual</Check>}
          {!withImages && <button type="button" className="link" onClick={() => setWithImages(true)}><ImagePlus />Adicionar imagens</button>}
          {withImages && <label>{replacing && exam.imageIds.length ? 'Mais imagens' : 'Imagens'}
            <input {...mark('images')} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setImages([...event.target.files ?? []])} />
            {note('images')}
          </label>}
          {images.length > 0 && <p className="hint">{images.length === 1 ? '1 imagem escolhida' : `${images.length} imagens escolhidas`}, {megabytes(images.reduce((sum, image) => sum + image.size, 0))}</p>}
          {replacing && exam.imageIds.length > 0 && <Check checked={keepImages} onChange={setKeepImages}>{exam.imageIds.length === 1 ? 'Manter a imagem já enviada' : `Manter as ${exam.imageIds.length} imagens já enviadas`}</Check>}
          {imagesOnly && (
            <fieldset {...mark('later')}><legend>E o laudo?</legend>
              <div className="chips">
                <button type="button" aria-pressed={later === true} onClick={() => setLater(true)}>Vou enviar depois</button>
                <button type="button" aria-pressed={later === false} onClick={() => setLater(false)}>Este exame não tem laudo</button>
              </div>
              {later && <p className="hint">O tutor já vê as imagens. O exame continua na lista, com o mesmo prazo, até o laudo ser enviado.</p>}
              {note('later')}
            </fieldset>
          )}
          {!replacing && others.length > 0 && (
            <fieldset><legend>Estes arquivos também são de</legend>
              <div className="chips">
                {others.map((item) => <button key={item.id} type="button" aria-pressed={also.includes(item.id)} onClick={() => setAlso(also.includes(item.id) ? also.filter((id) => id !== item.id) : [...also, item.id])}>{item.type}{item.performedOn && `, ${shortDate(item.performedOn)}`}</button>)}
              </div>
            </fieldset>
          )}
          <label>Recado ao tutor (opcional)
            <textarea rows={2} maxLength={500} placeholder="Ex.: seguimos com o mesmo tratamento até o retorno" value={message} onChange={(event) => setMessage(event.target.value)} />
          </label>
          {replacing && !completing && <label>Motivo da substituição<input {...mark('reason')} value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} />{note('reason')}</label>}
          {(withReport || total > 0) && <div><label className="check"><input {...mark('checked')} type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />Conferi: {!withReport ? 'as imagens são' : total ? 'o laudo e as imagens são' : 'o laudo é'} de {exam.pet}</label>{note('checked')}</div>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <p role="status" className="hint">{progress}</p>
        <button className="primary large" disabled={!!progress}><Upload />{progress ? 'Enviando' : action}</button>
      </form>
    </Dialog>
  );
}

/** Mostra o que foi enviado e permite substituir ou retirar. */
export function PublishedResult({ organization, exam, onSignedOut, onClose, onDone, onReplace, onLink }: Props & { onReplace: () => void; onLink: () => void }) {
  const { report, images, error: failure } = useFiles('/api/exams/files', exam.hasReport ? exam.reportId : null, exam.imageIds, onSignedOut, organization);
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
        {exam.reportPending && <p>O tutor vê as imagens. O laudo ainda precisa ser enviado.</p>}
        {!exam.hasReport ? null : report ? <a className="button secondary" href={report} target="_blank" rel="noreferrer"><FileText />Abrir laudo</a> : !failure && <p className="hint">Carregando o laudo</p>}
        {exam.imageIds.length > 0 && (
          <ul className="images" aria-label="Imagens do exame">
            {images.map((url, index) => <li key={url}><a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Imagem ${index + 1} de ${exam.imageIds.length}`} /></a></li>)}
          </ul>
        )}
        {exam.message && <p className="message">{exam.message}</p>}
        {organization.permissions.includes('core.links') && !withdrawing && <button type="button" className="primary" onClick={onLink}><MessageCircle />Avisar tutor</button>}
        {withdrawing && <label>Motivo da retirada<input {...mark('reason')} autoFocus value={reason} maxLength={240} onChange={(event) => setReason(event.target.value)} />{note('reason')}</label>}
        {(error || failure) && <p className="error" role="alert">{error || failure}</p>}
        {organization.permissions.includes('exams.publish') && (withdrawing
          ? <div className="buttons"><button className="primary" disabled={busy}>{busy ? 'Retirando' : 'Retirar resultado'}</button><button type="button" className="secondary" onClick={() => { setWithdrawing(false); setError(''); }}>Voltar</button></div>
          : <div className="buttons"><button type="button" className="secondary" onClick={onReplace}>{exam.reportPending ? <Upload /> : <RefreshCw />}{exam.reportPending ? 'Enviar laudo' : 'Substituir'}</button><button type="button" className="secondary" onClick={() => setWithdrawing(true)}><Undo2 />Retirar</button></div>)}
        <ExamHistory organization={organization} exam={exam} onSignedOut={onSignedOut} />
      </form>
    </Dialog>
  );
}
