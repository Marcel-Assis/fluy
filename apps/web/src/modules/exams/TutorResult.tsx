import type { PortalExam } from '@fluy/contracts/api';
import { ChevronLeft, ChevronRight, CircleCheck, Download, FileText, Images, Info, RotateCw, Share2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, download, messageOf } from '../../api.ts';
import { useBack } from '../../Dialog.tsx';
import { longDate } from './format.ts';

export const fileUrl = (id: string) => `/api/portal/files?id=${id}`;
const canShareFiles = () => {
  try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }); } catch { return false; }
};
const extensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Envia o arquivo pelo aplicativo que a pessoa escolher. Quem recebe não ganha acesso aos outros exames, como ganharia com o link. */
function ShareFile({ id, name, label, onSignedOut }: { id: string; name: string; label: string; onSignedOut: () => void }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!canShareFiles()) return null;

  async function share() {
    setBusy(true);
    setError('');
    try {
      let ready = file;
      if (!ready) {
        const blob = await download(fileUrl(id));
        ready = new File([blob], `${name}.${extensions[blob.type] ?? 'bin'}`, { type: blob.type });
        setFile(ready);
      }
      await navigator.share({ files: [ready] });
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      // Fechar a escolha não é erro. Se o arquivo demorou, o navegador pede outro toque, e o botão avisa.
      else if (!(failure instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(failure.name))) setError(messageOf(failure));
    }
    setBusy(false);
  }
  return (
    <>
      <button type="button" className="button plain" disabled={busy} onClick={share}><Share2 />{busy ? 'Preparando' : file ? 'Escolher para quem enviar' : label}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

/** Imagem que avisa quando não carrega, em vez de deixar um espaço vazio. */
function Picture({ id, alt, onFailed }: { id: string; alt: string; onFailed: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'shown' | 'failed'>('loading');
  if (state === 'failed') {
    return <button type="button" className="picture-failed" onClick={() => { setAttempt(attempt + 1); setState('loading'); }}><RotateCw />A imagem não carregou. Tentar de novo</button>;
  }
  return <img className={state} loading="lazy" src={`${fileUrl(id)}${attempt ? `&tentativa=${attempt}` : ''}`} alt={alt}
    onLoad={() => setState('shown')} onError={() => { setState('failed'); onFailed(); }} />;
}

/** Imagem em tela cheia. O botão voltar do celular fecha só ela. */
function Viewer({ ids, start, pet, onClose, onSignedOut, onFailed }: { ids: string[]; start: number; pet: string; onClose: () => void; onSignedOut: () => void; onFailed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  // Amplia a partir do meio, e não do canto vazio.
  useLayoutEffect(() => {
    const box = frame.current;
    if (zoomed && box) box.scrollTo((box.scrollWidth - box.clientWidth) / 2, (box.scrollHeight - box.clientHeight) / 2);
  }, [zoomed]);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useBack(() => { onClose(); return true; });
  const go = (to: number) => { if (to >= 0 && to < ids.length) { setIndex(to); setZoomed(false); } };
  const id = ids[index]!, name = `Imagem ${index + 1} de ${pet}`;
  return (
    <dialog ref={dialog} className="viewer" aria-label={`Imagens de ${pet}`} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => { if (event.key === 'ArrowLeft') go(index - 1); if (event.key === 'ArrowRight') go(index + 1); }}>
      <div className="viewer-bar">
        <button type="button" onClick={onClose}><X />Fechar</button>
        <span aria-live="polite">{index + 1} de {ids.length}</span>
        <button type="button" onClick={() => setZoomed(!zoomed)}>{zoomed ? <ZoomOut /> : <ZoomIn />}{zoomed ? 'Reduzir' : 'Ampliar'}</button>
      </div>
      <div ref={frame} className={zoomed ? 'viewer-image zoomed' : 'viewer-image'} tabIndex={0} role="group" aria-label="Imagem">
        <Picture key={id} id={id} alt={`Imagem ${index + 1} de ${ids.length}`} onFailed={onFailed} />
      </div>
      <div className="viewer-bar">
        <button type="button" aria-label="Imagem anterior" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft /></button>
        <span className="viewer-files">
          <a className="button" href={fileUrl(id)} download><Download />Baixar</a>
          <ShareFile key={id} id={id} name={name} label="Enviar" onSignedOut={onSignedOut} />
        </span>
        <button type="button" aria-label="Próxima imagem" disabled={index === ids.length - 1} onClick={() => go(index + 1)}><ChevronRight /></button>
      </div>
    </dialog>
  );
}

/** Resultado pronto. As imagens só são baixadas quando chegam perto da tela, para não gastar os dados do celular. */
export function TutorResult({ exam, today, onSignedOut, onFailed }: { exam: PortalExam; today: string; onSignedOut: () => void; onFailed: () => void }) {
  const [viewing, setViewing] = useState<number>();
  const total = exam.image_ids.length;
  return (
    <>
      <div><CircleCheck className="done" /><h1>{exam.report_pending ? `As imagens de ${exam.pet} estão prontas` : `O resultado de ${exam.pet} está pronto`}</h1><p className="muted">{exam.type}{exam.performed_on && `, exame feito em ${longDate(exam.performed_on)}`}</p></div>
      {exam.revised && <p className="notice info"><Info />A clínica corrigiu este resultado. Use este no lugar do que você viu antes.</p>}
      {exam.report_pending && <p>O laudo ainda vai ser enviado{exam.due_on && exam.due_on >= today && `, com previsão para ${longDate(exam.due_on)}`}.</p>}
      {exam.message && <section className="clinic-note"><h2>Recado da clínica</h2><p className="text">{exam.message}</p></section>}
      {exam.has_report !== false && (
        <div className="stack">
          <a className="button primary" href={fileUrl(exam.report_id!)} target="_blank" rel="noreferrer"><FileText />Abrir resultado</a>
          <a className="button plain" href={fileUrl(exam.report_id!)} download><Download />Baixar resultado</a>
          <ShareFile id={exam.report_id!} name={`Resultado de ${exam.pet}`} label="Enviar resultado a outra pessoa" onSignedOut={onSignedOut} />
          {canShareFiles() && <p className="hint">Quem recebe vê só este arquivo. O link da clínica mostra todos os seus exames.</p>}
        </div>
      )}
      {total > 0 && (
        <section className="stack">
          <h2><Images />{total === 1 ? 'Imagem' : `${total} imagens`}</h2>
          {exam.image_ids.map((id, index) => (
            <div key={id} className="picture">
              <Picture id={id} alt={`Imagem ${index + 1} de ${total}`} onFailed={onFailed} />
              <button type="button" className="picture-open" aria-label={`Ver a imagem ${index + 1} em tela cheia`} onClick={() => setViewing(index)}><ZoomIn /></button>
            </div>
          ))}
        </section>
      )}
      <p className="muted">Em caso de dúvida, converse com a clínica antes de mudar qualquer tratamento.</p>
      {viewing !== undefined && <Viewer ids={exam.image_ids} start={viewing} pet={exam.pet} onClose={() => setViewing(undefined)} onSignedOut={onSignedOut} onFailed={onFailed} />}
    </>
  );
}
