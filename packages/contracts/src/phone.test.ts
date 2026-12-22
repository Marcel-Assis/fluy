import { expect, test } from 'vitest';
import { formatPhone, normalizePhone } from './phone.ts';

test('formas diferentes do mesmo celular viram o mesmo número', () => {
  for (const value of ['11955550101', '(11) 95555-0101', '+55 11 95555-0101']) {
    expect(normalizePhone(value)).toBe('11955550101');
  }
  expect(formatPhone('11955550101')).toBe('(11) 95555-0101');
});

test('recusa telefone fixo, número incompleto e texto', () => {
  for (const value of ['1133334444', '955550101', '01955550101', '11955550101 ramal 2', '']) {
    expect(normalizePhone(value)).toBeNull();
  }
});
