import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, messageOf } from './api.ts';
import { Dialog } from './Dialog.tsx';

/** Janela com um formulário curto. `changed` cobre as mudanças feitas por botões, que o formulário não percebe sozinho. */
export function EditDialog({ title, save, onSaved, onClose, onSignedOut, children, changed = false, action = 'Salvar', dismiss = 'Cancelar' }: {
  title: string; save: () => Promise<unknown>; onSaved: () => void; onClose: () => void; onSignedOut: () => void; children: ReactNode; changed?: boolean; action?: string; dismiss?: string;
}) {
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await save();
      onSaved();
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
    }
  }
  return (
    <Dialog title={title} dismiss={dismiss} dirty={touched || changed} busy={busy} onClose={onClose}>
      <form onSubmit={submit} onChange={() => setTouched(true)}>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary large" disabled={busy}>{busy ? 'Salvando' : action}</button>
      </form>
    </Dialog>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{children}</span></label>;
}
