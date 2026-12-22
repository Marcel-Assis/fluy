import { X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, messageOf } from './api.ts';

/** Janela com um formulário curto. Fecha pelo botão, pela tecla Esc ou depois de salvar. */
export function EditDialog({ title, save, onSaved, onClose, onSignedOut, children, action = 'Salvar', dismiss = 'Cancelar' }: {
  title: string; save: () => Promise<unknown>; onSaved: () => void; onClose: () => void; onSignedOut: () => void; children: ReactNode; action?: string; dismiss?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await save();
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} className="register" aria-label={title} onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <form onSubmit={submit}>
        <button type="button" className="link" disabled={busy} onClick={() => dialog.current?.close()}><X />{dismiss}</button>
        <h1>{title}</h1>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary large" disabled={busy}>{busy ? 'Salvando' : action}</button>
      </form>
    </dialog>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{children}</span></label>;
}
