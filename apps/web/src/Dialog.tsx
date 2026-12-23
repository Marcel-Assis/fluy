import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

// Enquanto houver uma janela aberta, existe um passo a mais no histórico: o botão voltar do celular fecha só a janela.
const openDialogs: (() => boolean)[] = [];
let guarded = !!history.state?.dialog;
let leaving = false;
const guard = () => { history.pushState({ ...history.state, dialog: true }, ''); guarded = true; };
addEventListener('popstate', () => {
  const ours = leaving;
  leaving = false;
  guarded = !!history.state?.dialog;
  const top = openDialogs.at(-1);
  // A janela que não pode fechar agora continua protegida.
  if (top && !guarded && (ours || !top())) guard();
});

/** O botão voltar chama `onBack`, que responde se a janela fechou. */
export function useBack(onBack: () => boolean) {
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    const back = () => latest.current();
    openDialogs.push(back);
    if (!guarded && !leaving) guard();
    return () => {
      openDialogs.splice(openDialogs.indexOf(back), 1);
      // Depois desta volta: outra janela pode abrir no lugar desta e aproveitar o mesmo passo.
      setTimeout(() => {
        if (leaving) return;
        if (openDialogs.length && !guarded) guard();
        else if (!openDialogs.length && guarded) { leaving = true; history.back(); }
      });
    };
  }, []);
}

/** Janela da equipe e do tutor. Com `dirty`, pergunta antes de descartar o que foi preenchido. */
export function Dialog({ title, dirty = false, busy = false, dismiss = 'Cancelar', question = 'Descartar as mudanças?', onClose, children }: {
  title: string; dirty?: boolean; busy?: boolean; dismiss?: string; question?: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const focused = useRef<Element | null>(null);
  const [asking, setAsking] = useState(false);
  const id = useId();

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => { if (!asking && focused.current instanceof HTMLElement) focused.current.focus(); }, [asking]);

  function requestClose(): boolean {
    if (busy) return false;
    if (asking || !dirty) {
      if (!asking) onClose();
      setAsking(false);
      return !asking;
    }
    focused.current = document.activeElement;
    setAsking(true);
    return false;
  }
  useBack(requestClose);

  return (
    <dialog ref={dialog} className="register" aria-labelledby={asking ? `${id}-question` : id}
      // O seletor de arquivos também avisa quando é cancelado; só interessa o aviso da própria janela.
      onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); requestClose(); }}
      // O navegador fecha sozinho na segunda tecla Esc seguida; a janela volta até a pessoa decidir.
      onClose={(event) => { if (event.target === event.currentTarget && event.currentTarget.isConnected && !event.currentTarget.open) event.currentTarget.showModal(); }}>
      <div className="content" hidden={asking}>
        <button type="button" className="link" disabled={busy} onClick={requestClose}><X />{dismiss}</button>
        <h1 id={id}>{title}</h1>
        {children}
      </div>
      {asking && (
        <div className="content">
          <h1 id={`${id}-question`}>{question}</h1>
          <p>O que você preencheu será perdido.</p>
          <div className="buttons"><button type="button" className="primary" autoFocus onClick={() => setAsking(false)}>Continuar</button><button type="button" className="secondary" onClick={onClose}>Descartar</button></div>
        </div>
      )}
    </dialog>
  );
}
