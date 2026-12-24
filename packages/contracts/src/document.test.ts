import { expect, test } from 'vitest';
import { formatCpf, normalizeCpf } from './document.ts';

test('CPF: aceita com ou sem pontuação e recusa dígito errado', () => {
  expect(normalizeCpf('529.982.247-25')).toBe('52998224725');
  expect(normalizeCpf('52998224725')).toBe('52998224725');
  for (const wrong of ['529.982.247-24', '111.111.111-11', '123', '', 'abc']) expect(normalizeCpf(wrong)).toBeNull();
  expect(['5299', '5299822', '52998224725', '529982247259'].map(formatCpf)).toEqual(['529.9', '529.982.2', '529.982.247-25', '529.982.247-25']);
});
