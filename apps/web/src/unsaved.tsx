import { useEffect, useState } from 'react';
import { Dialog } from './Dialog.tsx';

let ask: ((go: () => void) => void) | undefined;

/** Troca de tela: se houver mudanças não salvas, pergunta antes. */
export const beforeLeaving = (go: () => void) => (ask ? ask(go) : go());

/** Pergunta que aparece quando alguém sai com `dirty` ligado. */
export function Unsaved({ dirty }: { dirty: boolean }) {
  const [pending, setPending] = useState<{ go: () => void }>();
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const hold = (go: () => void) => setPending({ go });
    ask = hold;
    addEventListener('beforeunload', warn);
    return () => {
      if (ask === hold) ask = undefined;
      removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
  if (!pending) return null;
  const stay = () => setPending(undefined);
  return (
    <Dialog title="Sair sem salvar?" dismiss="Fechar" onClose={stay}>
      <p>As mudanças em “Clínica” ainda não foram salvas.</p>
      <div className="buttons"><button type="button" className="primary" autoFocus onClick={stay}>Continuar editando</button><button type="button" className="secondary" onClick={() => { stay(); pending.go(); }}>Descartar</button></div>
    </Dialog>
  );
}
