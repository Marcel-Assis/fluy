import { expect, test } from 'vitest';
import { easyPin, isPin } from './pin.ts';

test('a senha tem 6 números', () => {
  expect(['123456', '12345', '1234567', '12345a', 123456, null].map(isPin)).toEqual([true, false, false, false, false, false]);
});

test('recusa senhas fáceis e pedaços do WhatsApp e do CPF', () => {
  const easy = (pin: string) => easyPin(pin, '11955550101', '52998224725');
  expect(['000000', '123456', '654321', '121212', '123123', '955550', '982247'].map(easy)).toEqual(Array(7).fill(true));
  expect(['135790', '482915', '112358'].map(easy)).toEqual([false, false, false]);
});
