import { formatTyping } from '@fluy/contracts/phone';
import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';

const digitsIn = (text: string) => text.replace(/\D/g, '').length;

/** Telefone com a pontuação aparecendo ao digitar, sem tirar o cursor do lugar de quem corrige no meio. */
export function PhoneInput({ value, onChange, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const before = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (before.current === undefined || document.activeElement !== input.current) return;
    let position = 0;
    while (position < value.length && digitsIn(value.slice(0, position)) < before.current) position++;
    before.current = undefined;
    input.current?.setSelectionRange(position, position);
  });
  return (
    <input type="tel" inputMode="tel" placeholder="(11) 90000-0000" {...rest} ref={input} value={value} onChange={(event) => {
      const { value: typed, selectionStart } = event.target;
      // No fim do texto o navegador já acerta o cursor.
      before.current = selectionStart !== null && selectionStart < typed.length ? digitsIn(typed.slice(0, selectionStart)) : undefined;
      onChange(formatTyping(typed));
    }} />
  );
}
