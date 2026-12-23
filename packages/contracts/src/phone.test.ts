import { expect, test } from 'vitest';
import { formatTyping, formatPhone, normalizePhone } from './phone.ts';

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

test('formata o telefone enquanto é digitado', () => {
  expect(['', '1', '11', '119', '1195555', '11955550', '11955550101', '1155550100', '+55 11 95555-0101', '119555501012'].map(formatTyping))
    .toEqual(['', '(1', '(11', '(11) 9', '(11) 95555', '(11) 95555-0', '(11) 95555-0101', '(11) 5555-0100', '(11) 95555-0101', '119555501012']);
});
