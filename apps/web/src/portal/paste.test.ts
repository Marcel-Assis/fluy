import { expect, test } from 'vitest';
import { readPasted } from './paste.ts';

test('acha o código ou o link no que foi colado', () => {
  const token = `123456-${'a'.repeat(36)}`, link = `https://fluy.test/ver#${token}`;
  // Mensagens que a equipe enviava antes de o tutor entrar sozinho. Continuam valendo.
  expect(readPasted(`Olá! Aqui é da Clínica. Um resultado ficou pronto neste link: ${link}\n\nSe perder o link, entre em fluy.test/ver com este WhatsApp e o código 012345. O código é sempre o mesmo.`)).toEqual({ code: '012345' });
  expect(readPasted(`Olá! Aqui é da Clínica. Um resultado ficou pronto neste link: ${link}\n\nQuem tem este link vê os exames.`)).toEqual({ link: token });
  expect(readPasted(' 012 345 ')).toEqual({ code: '012345' });
  expect(readPasted('(11) 95555-0101')).toBeNull();
  expect(readPasted('sem números')).toBeNull();
});
