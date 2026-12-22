import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { handle } from '../../apps/api/src/app.ts';
import type { Services } from '../../apps/api/src/core/services.ts';
import type { Panel, Session } from '../../packages/contracts/src/api.ts';
import { createClinic, createDatabase, fakeAuth, fakeFiles, type Clinic } from './database.ts';

let database: Awaited<ReturnType<typeof createDatabase>>;
let pool: pg.Pool;
beforeAll(async () => { database = await createDatabase(); pool = database.pool; });
afterAll(() => database?.drop());

/** Navegador mínimo: guarda cookies e manda a origem. */
function browser(clinic: Clinic, organization = clinic.org, files = fakeFiles()) {
  const auth = fakeAuth({ 'equipe@exemplo.test': { user: clinic.user, password: 'senha-ficticia' } });
  const services: Services = {
    auth, files, scan: async (bytes) => !new TextDecoder().decode(bytes).includes('VIRUS'), allowLogin: async () => true,
    async connect() {
      const client = await pool.connect();
      return { query: (sql, values) => client.query(sql, values), end: async () => client.release() };
    },
  };
  const cookies = new Map<string, string>();
  const call = async (method: string, path: string, body?: object | string) => {
    const response = await handle(new Request(`https://fluy.test${path}`, {
      method, body: typeof body === 'string' ? Uint8Array.from(body, (c) => c.charCodeAt(0)) : body && JSON.stringify(body),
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
    return { status: response.status, body: response.headers.get('content-type')?.startsWith('application/json') ? await response.json() as any : await response.text() };
  };
  const signIn = (password = 'senha-ficticia') => call('POST', '/api/session', { email: 'equipe@exemplo.test', password });
  return { auth, call, signIn, cookies, files };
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
  await call('POST', '/api/exams', input(clinic, { customer_id: known.body[0].id, customer_name: 'Maria Oliveira', type_ids: [clinic.bloodTest], performed_on: null }));
  const both = (await call('GET', '/api/exams')).body as Panel;
  expect(both.exams.map((exam) => exam.tutor)).toEqual(['Maria Oliveira', 'Maria Oliveira']);
  const panel = { ...both, exams: both.exams.filter((exam) => exam.type === 'Radiografia') };
  expect(panel.exams).toMatchObject([{ pet: 'Thor', type: 'Radiografia', mine: true, stage: 'processing', version: 1 }]);
  expect(panel.types).toHaveLength(2);
  const waiting = both.exams.find((exam) => exam.type !== 'Radiografia')!;
  expect(waiting.stage).toBe('requested');
  const change = { id: waiting.id, version: 1, command: { kind: 'perform', date: both.today } };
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

test('envia laudo e imagem, publica, substitui e retira', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), desk = await createClinic(pool, ['exams.view', 'exams.register']);
  const { call, signIn, files } = browser(clinic);
  await signIn();
  const pdf = (text: string) => `%PDF-1.7 ${text} %%EOF`;
  const image = '\x89PNG\r\n\x1a\nimagem';
  const id = (await call('POST', '/api/exams', input(clinic))).body.exams[0].id as string;
  for (const body of ['texto', pdf('VIRUS')]) expect((await call('POST', `/api/exams/reports?exam=${id}`, body)).status).toBe(400);
  expect(files.stored.size).toBe(0);
  const first = (await call('POST', `/api/exams/reports?exam=${id}`, pdf('um'))).body.id;
  const picture = (await call('POST', `/api/exams/images?report=${first}`, image)).body.id;
  expect((await call('GET', '/api/exams/published')).body).toEqual([]);
  expect((await call('POST', '/api/exams/publish', { id, version: 1, report: first })).body).toEqual({ version: 2 });
  expect((await call('GET', '/api/exams')).body.exams).toEqual([]);
  expect((await call('GET', '/api/exams/published')).body).toMatchObject([{ id, reportId: first, imageIds: [picture], version: 2 }]);
  expect((await call('GET', `/api/exams/files?id=${first}`)).body).toBe(pdf('um'));
  expect((await call('GET', `/api/exams/files?id=${picture}`)).status).toBe(200);
  // Imagem não entra em laudo já publicado.
  expect((await call('POST', `/api/exams/images?report=${first}`, image)).status).toBe(403);

  const second = (await call('POST', `/api/exams/reports?exam=${id}`, pdf('dois'))).body.id;
  expect((await call('POST', '/api/exams/publish', { id, version: 2, report: second })).status).toBe(400);
  expect((await call('POST', '/api/exams/publish', { id, version: 2, report: second, reason: 'Laudo corrigido' })).status).toBe(200);
  expect((await call('GET', '/api/exams/published')).body).toMatchObject([{ reportId: second, imageIds: [] }]);
  expect((await call('POST', '/api/exams/withdraw', { id, version: 3, reason: 'Pet errado' })).status).toBe(200);
  expect((await call('GET', '/api/exams')).body.exams).toMatchObject([{ id, stage: 'processing' }]);

  const outsider = browser(other, other.org, files);
  await outsider.signIn();
  expect((await outsider.call('GET', `/api/exams/files?id=${first}`)).status).toBe(404);
  expect((await outsider.call('POST', `/api/exams/reports?exam=${id}`, pdf('x'))).status).toBe(403);
  const reception = browser(desk);
  await reception.signIn();
  const theirs = (await reception.call('POST', '/api/exams', input(desk))).body.exams[0].id;
  expect((await reception.call('POST', `/api/exams/reports?exam=${theirs}`, pdf('x'))).status).toBe(403);
});

test('falha ao guardar o arquivo não deixa laudo registrado', async () => {
  const clinic = await createClinic(pool);
  const files = fakeFiles();
  files.put = async () => { throw new Error('fora do ar'); };
  const { call, signIn } = browser(clinic, clinic.org, files);
  await signIn();
  const id = (await call('POST', '/api/exams', input(clinic))).body.exams[0].id;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await call('POST', `/api/exams/reports?exam=${id}`, '%PDF-1.7 %%EOF')).status).toBe(500);
  log.mockRestore();
  expect((await pool.query('select 1 from exams.report_versions where exam_id = $1', [id])).rowCount).toBe(0);
});

test('tutor entra pelo link, vê só o que é dele e perde o acesso se o celular for corrigido', async () => {
  const clinic = await createClinic(pool), files = fakeFiles();
  const { call, signIn } = browser(clinic, clinic.org, files);
  await signIn();
  const id = (await call('POST', '/api/exams', input(clinic))).body.exams[0].id as string;
  const other = (await call('POST', '/api/exams', input(clinic, { phone: '11955550202', beneficiary_name: 'Pipoca' }))).body.exams[0].id as string;
  const publish = async (exam: string) => {
    const report = (await call('POST', `/api/exams/reports?exam=${exam}`, '%PDF-1.7 laudo %%EOF')).body.id as string;
    const image = (await call('POST', `/api/exams/images?report=${report}`, '\x89PNG\r\n\x1a\nimagem')).body.id as string;
    return { report, image, go: (version: number, reason?: string) => call('POST', '/api/exams/publish', { id: exam, version, report, reason }) };
  };
  const link = async () => (await call('POST', '/api/exams/link', { id })).body.code as string;
  const code = await link();

  const tutor = browser(clinic, undefined, files);
  expect((await tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await tutor.call('POST', '/api/portal/open', { code: 'x'.repeat(43) })).status).toBe(404);
  expect((await tutor.call('POST', '/api/portal/open', { code })).body).toEqual({ organization: 'Clínica Exemplo', brand_color: null });
  expect((await tutor.call('GET', '/api/portal/exams')).body.exams).toMatchObject([{ id, pet: 'Thor', report_id: null }]);
  expect((await tutor.call('GET', '/api/exams')).status).toBe(401);

  const mine = await publish(id), theirs = await publish(other);
  const status = async (file: string) => (await tutor.call('GET', `/api/portal/files?id=${file}`)).status;
  // Enviado, mas ainda não publicado.
  expect([await status(mine.report), await status(mine.image)]).toEqual([404, 404]);
  await mine.go(1);
  await theirs.go(1);
  expect([await status(mine.report), await status(mine.image)]).toEqual([200, 200]);
  expect([await status(theirs.report), await status(theirs.image)]).toEqual([404, 404]);
  const session = tutor.cookies.get('__Host-fluy-portal');
  expect((await tutor.call('POST', '/api/portal/open', { code: await link() })).status).toBe(200);
  expect(tutor.cookies.get('__Host-fluy-portal')).toBe(session);

  const replaced = await publish(id);
  await replaced.go(2, 'Laudo corrigido');
  expect([await status(mine.report), await status(replaced.report)]).toEqual([404, 200]);
  await call('POST', '/api/exams/withdraw', { id, version: 3, reason: 'Pet errado' });
  expect(await status(replaced.report)).toBe(404);

  expect((await call('POST', '/api/exams/phone', { id, phone: '123' })).status).toBe(400);
  expect((await call('POST', '/api/exams/phone', { id, phone: '(11) 95555-0909' })).status).toBe(200);
  expect((await tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await tutor.call('POST', '/api/portal/open', { code })).status).toBe(404);
});

test('só quem tem permissão, e na própria clínica, gera link', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), viewer = await createClinic(pool, ['exams.view', 'exams.register']);
  const { call, signIn } = browser(clinic);
  await signIn();
  const id = (await call('POST', '/api/exams', input(clinic))).body.exams[0].id;
  const outsider = browser(other);
  await outsider.signIn();
  for (const path of ['link', 'phone']) expect((await outsider.call('POST', `/api/exams/${path}`, { id, phone: '11955550909' })).status).toBe(404);
  const limited = browser(viewer);
  await limited.signIn();
  const theirs = (await limited.call('POST', '/api/exams', input(viewer))).body.exams[0].id;
  for (const path of ['link', 'phone']) expect((await limited.call('POST', `/api/exams/${path}`, { id: theirs, phone: '11955550909' })).status).toBe(403);
});
