import { useEffect, useRef, useState } from 'react';

/**
 * Erros ao lado de cada campo. Aparecem na primeira tentativa de enviar e somem conforme a pessoa corrige.
 * `problems` traz a mensagem de cada campo com erro, na ordem da tela.
 */
export function useFields<Name extends string>(problems: Partial<Record<Name, string | false>>) {
  const form = useRef<HTMLFormElement>(null);
  const [attempts, setAttempts] = useState(0);
  const messageOf = (name: Name) => (attempts > 0 && problems[name]) || '';

  useEffect(() => {
    if (!attempts) return;
    const first = form.current?.querySelector<HTMLElement>('[data-invalid]');
    const control = first?.matches('input, select') ? first : first?.querySelector<HTMLElement>('input, select, button');
    control?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'center' });
  }, [attempts]);

  return {
    form,
    /** Verdadeiro se algum campo impede o envio; leva a pessoa até o primeiro. */
    refuse(): boolean {
      const found = Object.values(problems).some(Boolean);
      setAttempts((count) => (found ? count + 1 : 0));
      return found;
    },
    /** Marca o campo, ou o grupo de botões, com erro. */
    mark: (name: Name) => (messageOf(name) ? { 'data-invalid': true, 'aria-invalid': true } as const : {}),
    note: (name: Name) => messageOf(name) && <span className="field-error" role="alert">{messageOf(name)}</span>,
  };
}
