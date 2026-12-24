import { expect, test } from 'vitest';
import { whatsappLink } from './message.ts';

test('mensagem abre inteira no WhatsApp', () => {
  const url = new URL(whatsappLink('11955550101', 'Clínica A & B #1'));
  expect(url.pathname).toBe('/5511955550101');
  expect(url.searchParams.get('text')).toBe('Clínica A & B #1');
  expect(whatsappLink('11955550101')).toBe('https://wa.me/5511955550101');
  expect(whatsappLink(null, 'Oi')).toBe('https://wa.me/?text=Oi');
});
