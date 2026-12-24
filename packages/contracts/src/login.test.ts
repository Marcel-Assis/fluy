import { expect, test } from 'vitest';
import { loginEmail, loginOf, suggestLogin } from './login.ts';

test('usuário e e-mail viram o endereço de entrada, e o endereço interno não pode ser digitado', () => {
  expect(loginEmail(' Camila.Souza ')).toBe('camila.souza@equipe.fluy.invalid');
  expect(loginOf('camila.souza@equipe.fluy.invalid')).toBe('camila.souza');
  expect(loginEmail('Ana@Exemplo.test')).toBe('ana@exemplo.test');
  expect(loginOf('ana@exemplo.test')).toBe('ana@exemplo.test');
  for (const typed of ['', 'ab', 'camila souza', 'camíla', '.camila', 'camila@equipe.fluy.invalid', 'a@b']) expect(loginEmail(typed)).toBeNull();
});

test('sugere usuário a partir do nome', () => {
  expect(suggestLogin('Dra. Camila Araújo de Souza')).toBe('camila.souza');
  expect(suggestLogin('Recepção')).toBe('recepcao');
  expect(suggestLogin('Dr.')).toBe('');
});
