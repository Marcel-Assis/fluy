import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { handle } from '../../apps/api/src/app.ts';
import type { Services } from '../../apps/api/src/core/services.ts';
import type { Panel, Session } from '../../packages/contracts/src/api.ts';
import { createClinic, createDatabase, fakeAuth, type Clinic } from './database.ts';

let database: Awaited<ReturnType<typeof createDatabase>>;
let pool: pg.Pool;
beforeAll(async () => { database = await createDatabase(); pool = database.pool; });
afterAll(() => database?.drop());

/** Navegador mínimo: guarda cookies e manda a origem. */
function browser(clinic: Clinic, organization = clinic.org) {
  const auth = fakeAuth({ 'equipe@exemplo.test': { user: clinic.user, password: 'senha-ficticia' } });
  const services: Services = {
    auth, allowLogin: async () => true,
    async connect() {
      const client = await pool.connect();
      return { query: (sql, values) => client.query(sql, values), end: async () => client.release() };
    },
  };
  const cookies = new Map<string, string>();
  const call = async (method: string, path: string, body?: object) => {
    const response = await handle(new Request(`https://fluy.test${path}`, {
      method, body: body && JSON.stringify(body),
      headers: {
        origin: 'https://fluy.test', 'content-type': 'application/json', 'x-fluy-organization': organization,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      },
    }), services, async () => new Response());
    for (const line of response.headers.getSetCookie()) {
      expect(line).toMatch(/^__Host-.*; Path=\/; Secure; HttpOnly; SameSite=Strict/);
      const [name, value] = line.split(';')[0]!.split('=') as [string, string];
      if (value) cookies.set(name, value); else cookies.delete(name);
    }
    return { status: response.status, body: await response.json() as any };
  };
  const signIn = (password = 'senha-ficticia') => call('POST', '/api/session', { email: 'equipe@exemplo.test', password });
  return { auth, call, signIn, cookies };
}
const input = (clinic: Clinic, extra: object = {}) => ({
  key: randomUUID(), unit_id: clinic.unit, phone: '(11) 95555-0101', beneficiary_name: 'Thor', type_ids: [clinic.radiography], professional_id: clinic.professional, ...extra,
});

test('entra, registra, vê no painel, avança etapa e sai', async () => {
  const clinic = await createClinic(pool);
  await pool.query("update core.organizations set brand_color = '#00a99d' where id = $1", [clinic.org]);
  const { call, signIn, cookies } = browser(clinic);
  expect((await signIn('errada')).status).toBe(401);
  expect((await call('GET', '/api/exams')).body.code).toBe('signed_out');
  const session = (await signIn()).body as Session;
  expect(session.organizations).toMatchObject([{ id: clinic.org, brandColor: '#00a99d', person: 'Pessoa Exemplo', units: [{ id: clinic.unit, name: 'Unidade Centro' }] }]);
  expect((await call('POST', '/api/exams', input(clinic))).status).toBe(200);
  const known = await call('POST', '/api/exams/customers', { unit_id: clinic.unit, phone: '11955550101' });
  expect(known.body).toMatchObject([{ name: null, pets: [{ name: 'Thor' }] }]);
  // O nome do tutor, opcional, completa um cadastro que ainda não tinha nome.
  await call('POST', '/api/exams', input(clinic, { customer_id: known.body[0].id, customer_name: 'Maria Oliveira', type_ids: [clinic.bloodTest] }));
  const both = (await call('GET', '/api/exams')).body as Panel;
  expect(both.exams.map((exam) => exam.tutor)).toEqual(['Maria Oliveira', 'Maria Oliveira']);
  const panel = { ...both, exams: both.exams.filter((exam) => exam.type === 'Radiografia') };
  expect(panel.exams).toMatchObject([{ pet: 'Thor', type: 'Radiografia', mine: true, stage: 'processing', version: 1 }]);
  expect(panel.types).toHaveLength(2);
  const change = { id: panel.exams[0]!.id, version: 1, command: { kind: 'stage', stage: 'review' } };
  expect((await call('POST', '/api/exams/change', change)).body).toEqual({ version: 2 });
  expect(await call('POST', '/api/exams/change', change)).toMatchObject({ status: 409, body: { code: 'stale' } });
  expect((await call('DELETE', '/api/session')).status).toBe(200);
  expect(cookies.size).toBe(0);
  expect((await call('GET', '/api/exams')).status).toBe(401);
});

test('sessão vencida se renova sem perder a operação, mesmo recusada', async () => {
  const clinic = await createClinic(pool);
  const { auth, call, signIn } = browser(clinic);
  await signIn();
  auth.expire();
  expect((await call('POST', '/api/exams', input(clinic))).status).toBe(200);
  auth.expire();
  expect((await call('POST', '/api/exams', input(clinic))).body.code).toBe('repeated_exam');
  expect((await call('GET', '/api/exams')).status).toBe(200);
});

test('empresa de outro cliente, permissão ausente e entrada inválida são recusadas', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), desk = await createClinic(pool, ['exams.view']);
  const outsider = browser(clinic, other.org);
  await outsider.signIn();
  expect((await outsider.call('GET', '/api/exams')).status).toBe(403);
  const viewer = browser(desk);
  await viewer.signIn();
  expect((await viewer.call('GET', '/api/exams')).status).toBe(200);
  expect((await viewer.call('POST', '/api/exams', input(desk))).status).toBe(403);
  const mine = browser(clinic);
  await mine.signIn();
  for (const body of [input(clinic, { phone: '1133334444' }), input(clinic, { type_ids: ['x'] }), input(clinic, { extra: 1 }), input(clinic, { performed_on: '2026-02-30' }), {}]) {
    expect((await mine.call('POST', '/api/exams', body)).status).toBe(400);
  }
  expect((await mine.call('POST', '/api/exams/change', { id: randomUUID(), version: 1, command: { kind: 'cancel', reason: 'x' } })).status).toBe(400);
  await pool.query('update core.memberships set active = false where user_id = $1', [clinic.user]);
  expect((await mine.call('GET', '/api/exams')).status).toBe(403);
});
