import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, messageOf } from './api.ts';
import { Dialog } from './Dialog.tsx';

/** O que toda janela de cadastro recebe da lista que a abriu. */
export interface EditProps { organizationId: string; onSaved: () => void; onClose: () => void; onSignedOut: () => void }

/** Janela com um formulário curto. `changed` cobre as mudanças feitas por botões, que o formulário não percebe sozinho. */
export function EditDialog({ title, save, onSaved, onClose, onSignedOut, children, changed = false, action = 'Salvar', dismiss = 'Cancelar', danger = false }: {
  title: string; save: () => Promise<unknown>; onSaved: () => void; onClose: () => void; onSignedOut: () => void; children: ReactNode; changed?: boolean; action?: string; dismiss?: string; danger?: boolean;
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
        <button className={danger ? 'primary large danger' : 'primary large'} disabled={busy}>{busy ? 'Salvando' : action}</button>
      </form>
    </Dialog>
  );
}

export function Check({ checked, disabled = false, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /><span>{children}</span></label>;
}
