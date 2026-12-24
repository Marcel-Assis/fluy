import { useState } from 'react';
import { Dialog } from './Dialog.tsx';

/** Aviso de privacidade em uma janela, para quem quer ler sem sair da página. */
export function Privacy({ label = 'Privacidade', organization, text }: { label?: string; organization?: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Dialog title="Privacidade" dismiss="Fechar" onClose={() => setOpen(false)}>
          {organization && <p className="muted">{organization}</p>}
          <p className="text">{text}</p>
        </Dialog>
      )}
    </>
  );
}
