import { expect, test } from 'vitest';
import { supabaseAuth } from './auth.ts';

const id = '7a0c1f3e-5b1d-4c55-9d5e-2f6f0a1b2c3d';

test('conta com senha provisória é criada, reconhecida, trocada e encerrada com a chave de administração', async () => {
  const sent: { method: string; path: string; key: string; body: Record<string, any> }[] = [];
  const answers: [number, object][] = [[200, { id }], [422, { error_code: 'email_exists' }], [200, { id, email: 'ana@equipe.fluy.invalid', app_metadata: { temporary_password: true } }], [200, { id }], [200, { id }]];
  const auth = supabaseAuth('https://banco.test', 'publica', 'secreta', async (url, init) => {
    sent.push({ method: init!.method!, path: String(url), key: (init!.headers as Record<string, string>).apikey!, body: init!.body ? JSON.parse(String(init!.body)) : {} });
    const [status, body] = answers.shift()!;
    return Response.json(body, { status });
  });
  expect(await auth.create('ana@equipe.fluy.invalid', 'provisoria-1')).toBe(id);
  expect(await auth.create('ana@equipe.fluy.invalid', 'provisoria-1')).toBeNull();
  expect(await auth.user('codigo')).toEqual({ id, email: 'ana@equipe.fluy.invalid', temporary: true });
  expect(await auth.update(id, { password: 'senha-nova-1', temporary: false })).toBe(true);
  expect(await auth.retire(id)).toBe(true);

  const users = 'https://banco.test/auth/v1/admin/users';
  expect(sent[0]).toEqual({ method: 'POST', path: users, key: 'secreta', body: { email: 'ana@equipe.fluy.invalid', password: 'provisoria-1', email_confirm: true, app_metadata: { temporary_password: true } } });
  expect(sent[2]).toMatchObject({ method: 'GET', path: 'https://banco.test/auth/v1/user', key: 'publica' });
  expect(sent[3]).toEqual({ method: 'PUT', path: `${users}/${id}`, key: 'secreta', body: { password: 'senha-nova-1', app_metadata: { temporary_password: false } } });
  expect(sent[4]!.body.email).toMatch(/^saiu-.*@equipe\.fluy\.invalid$/);
  expect(sent[4]!.body.password.length).toBeGreaterThan(40);
});
