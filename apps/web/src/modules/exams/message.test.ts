import { expect, test } from 'vitest';
import { portalLink } from '../../link.ts';
import { tutorMessage, whatsappLink } from './message.ts';

test('mensagem abre no WhatsApp do tutor com o link inteiro', () => {
  const link = portalLink('https://fluy.test', 'codigo-_1');
  expect(link).toBe('https://fluy.test/ver#codigo-_1');
  const url = new URL(whatsappLink('11955550101', tutorMessage('Clínica A & B', link, true)));
  expect(url.pathname).toBe('/5511955550101');
  expect(url.searchParams.get('text')).toContain(`Clínica A & B. Um resultado ficou pronto neste link: ${link}`);
  expect(url.searchParams.get('text')).not.toContain('código');
  expect(tutorMessage('Clínica', link, false, { address: 'fluy.test/ver', code: '012345' })).toContain('entre em fluy.test/ver com este WhatsApp e o código 012345.');
});
