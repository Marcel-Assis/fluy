import { expect, test } from 'vitest';
import { portalLink } from '../link.ts';
import { tutorMessage } from '../modules/exams/message.ts';
import { readPasted } from './paste.ts';

test('acha o código ou o link no que foi colado', () => {
  const token = `123456-${'a'.repeat(36)}`, link = portalLink('https://fluy.test', token);
  expect(readPasted(tutorMessage('Clínica', link, true, { address: 'fluy.test/ver', code: '012345' }))).toEqual({ code: '012345' });
  // Mensagem de quem envia só o link.
  expect(readPasted(tutorMessage('Clínica', link, true))).toEqual({ link: token });
  expect(readPasted(' 012 345 ')).toEqual({ code: '012345' });
  expect(readPasted('(11) 95555-0101')).toBeNull();
  expect(readPasted('sem números')).toBeNull();
});
