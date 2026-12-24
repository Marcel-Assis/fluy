import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { runBackup, type CopyStore } from '../../apps/api/src/core/backup.ts';
import { purgeExpired } from '../../apps/api/src/core/purge.ts';
import { sendDailyNotices } from '../../apps/api/src/modules/exams/daily.ts';
import { handle } from '../../apps/api/src/app.ts';
import type { Services } from '../../apps/api/src/core/services.ts';
import type { CustomerData, CustomerFile, Panel, Reception, Session } from '../../packages/contracts/src/api.ts';
import { readCopy, restoreDatabase } from '../../scripts/restore.ts';
import { allPermissions, asApi, createClinic, createDatabase, fakeAuth, fakeFiles, type Clinic } from './database.ts';

let database: Awaited<ReturnType<typeof createDatabase>>;
let pool: pg.Pool;
beforeAll(async () => { database = await createDatabase(); pool = database.pool; });
afterAll(() => database?.drop());

/** Navegador mínimo: guarda cookies e manda a origem. */
function browser(clinic: Clinic, organization = clinic.org, files = fakeFiles(), database = pool) {
  const auth = fakeAuth({ 'equipe@exemplo.test': { user: clinic.user, password: 'senha-ficticia' } }, database);
  const services: Services = {
    auth, files, scan: async (bytes) => !new TextDecoder().decode(bytes).includes('VIRUS'), allowLogin: async () => true,
    async connect() {
      const client = await database.connect();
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
  const signIn = (password = 'senha-ficticia', email = 'equipe@exemplo.test') => call('POST', '/api/session', { login: email, password });
  return { auth, call, signIn, cookies, files, services };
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
  // Para sugerir prazos: a regra de cada tipo e os dias sem expediente, só de hoje em diante.
  expect(panel.types.every((type) => typeof type.businessDays === 'boolean')).toBe(true);
  expect(panel.holidays.some((day) => day.endsWith('-12-25'))).toBe(true);
  expect(panel.holidays.every((day) => day >= panel.today)).toBe(true);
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
  expect((await mine.call('POST', '/api/exams/change', { id: randomUUID(), version: 1, command: { kind: 'cancel', reason: 'x' } })).status).toBe(403);
  expect((await mine.call('POST', '/api/exams/change', { id: 'x', version: 1, command: { kind: 'tudo' } })).status).toBe(400);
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
  const [{ due_on: due }] = (await tutor.call('GET', '/api/portal/exams')).body.exams;
  const reminder = await tutor.call('GET', `/api/portal/reminder?date=${due}`);
  expect(reminder.status).toBe(200);
  expect(reminder.body).toContain(`DTSTART;VALUE=DATE:${due.replaceAll('-', '')}\r\n`);
  expect(reminder.body).not.toContain('Thor');
  expect((await tutor.call('GET', '/api/portal/reminder?date=2020-01-01')).status).toBe(404);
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
  const home = async () => (await tutor.call('GET', '/api/portal/exams')).body.exams;
  // O laudo novo ainda não foi aberto, e o tutor é avisado de que o que ele viu mudou.
  expect(await home()).toMatchObject([{ id, opened: false, revised: true, first_due_on: null }]);
  expect([await status(mine.report), await status(replaced.report)]).toEqual([404, 200]);
  expect(await home()).toMatchObject([{ opened: true, revised: true }]);
  await call('POST', '/api/exams/withdraw', { id, version: 3, reason: 'Pet errado' });
  expect(await status(replaced.report)).toBe(404);
  expect(await home()).toMatchObject([{ stage: 'processing', opened: false, revised: true }]);

  expect((await call('POST', '/api/exams/phone', { id, phone: '123' })).status).toBe(400);
  expect((await call('POST', '/api/exams/phone', { id, phone: '(11) 95555-0909' })).status).toBe(200);
  expect((await tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await tutor.call('POST', '/api/portal/open', { code })).status).toBe(404);
});

test('tutor entra com WhatsApp e código fixo, que muda só quando a equipe troca ou corrige o número', async () => {
  const phone = '11955557001';
  const clinic = await createClinic(pool), second = await createClinic(pool);
  const staff = browser(clinic), other = browser(second);
  await staff.signIn();
  await other.signIn();
  const id = (await staff.call('POST', '/api/exams', input(clinic, { phone }))).body.exams[0].id as string;
  const theirs = (await other.call('POST', '/api/exams', input(second, { phone, beneficiary_name: 'Nina' }))).body.exams[0].id as string;
  const access = async (body: object = {}) => (await staff.call('POST', '/api/exams/link', { id, ...body })).body as { code: string; entry: string };
  const { code, entry } = await access();
  expect(entry).toMatch(/^\d{6}$/);
  expect((await access()).entry).toBe(entry);
  const elsewhere = (await other.call('POST', '/api/exams/link', { id: theirs })).body.entry as string;
  expect(elsewhere).not.toBe(entry);

  const enter = async (value: string, number = phone) => {
    const tutor = browser(clinic);
    const { status, body } = await tutor.call('POST', '/api/portal/enter', { phone: number, password: value });
    return { status, body, tutor, pets: status === 200 ? (await tutor.call('GET', '/api/portal/exams')).body.exams.map((exam: { pet: string }) => exam.pet) : [] };
  };
  // O código diz em qual clínica o mesmo celular entra.
  expect((await enter(entry, '(11) 95555-7001')).pets).toEqual(['Thor']);
  expect((await enter(elsewhere)).pets).toEqual(['Nina']);
  expect([(await enter('12')).status, (await enter(entry, '11955557002')).status]).toEqual([400, 401]);

  // Sair encerra só aquele aparelho.
  const first = await enter(entry), kept = await enter(entry);
  const copy = first.tutor.cookies.get('__Host-fluy-portal')!;
  await first.tutor.call('DELETE', '/api/portal/session');
  expect(first.tutor.cookies.size).toBe(0);
  first.tutor.cookies.set('__Host-fluy-portal', copy);
  expect((await first.tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await kept.tutor.call('GET', '/api/portal/exams')).status).toBe(200);

  const renewed = (await access({ renew: true })).entry;
  expect(renewed).not.toBe(entry);
  expect((await enter(entry)).status).toBe(401);
  expect((await kept.tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await kept.tutor.call('POST', '/api/portal/open', { code })).status).toBe(404);

  await staff.call('POST', '/api/exams/phone', { id, phone: '11955557003' });
  expect((await enter(renewed, '11955557003')).status).toBe(401);
  expect((await enter((await access()).entry, '11955557003')).pets).toEqual(['Thor']);
});

test('tutor usa o CPF só no primeiro acesso, cria a senha e escolhe a clínica quando há mais de uma', async () => {
  const phone = '11955557020', cpf = '52998224725', right = '11144477735', pin = '482915';
  const clinic = await createClinic(pool), second = await createClinic(pool);
  const staff = browser(clinic), other = browser(second);
  await staff.signIn();
  await other.signIn();
  // Este teste erra de propósito mais do que o limite permite.
  const forgive = () => pool.query('delete from core.code_attempts');
  expect((await staff.call('POST', '/api/exams', input(clinic, { phone, document: '52998224724' }))).status).toBe(400);
  const known = async () => (await staff.call('POST', '/api/exams/customers', { phone, unit_id: clinic.unit })).body;
  expect(await known()).toEqual([]);
  // Sem CPF o exame é registrado, e o CPF pode vir no próximo.
  await staff.call('POST', '/api/exams', input(clinic, { phone }));
  expect(await known()).toMatchObject([{ has_document: false }]);
  const { customer_id: customer } = (await staff.call('POST', '/api/exams', input(clinic, { phone, type_ids: [clinic.bloodTest], document: '529.982.247-25' }))).body;
  expect(await known()).toMatchObject([{ has_document: true }]);
  expect(JSON.stringify(await known())).not.toContain(cpf);

  const enter = async (body: object) => {
    const tutor = browser(clinic);
    return { tutor, ...(await tutor.call('POST', '/api/portal/enter', { phone, ...body })) };
  };
  const pets = async ({ tutor }: { tutor: typeof staff }) => ((await tutor.call('GET', '/api/portal/exams')).body.exams ?? []).map((exam: { pet: string }) => exam.pet);
  // Só o CPF não abre os exames: antes é preciso criar a senha.
  const asked = await enter({ document: cpf });
  expect(asked).toMatchObject({ status: 200, body: { create_password: true } });
  expect(asked.tutor.cookies.size).toBe(0);
  expect((await enter({ document: right })).status).toBe(401);
  for (const bad of ['123456', '12345', '982247', '555702', 482915]) expect([bad, (await enter({ document: cpf, password: bad })).status]).toEqual([bad, 400]);
  expect((await enter({ document: '123' })).status).toBe(400);
  const first = await enter({ document: cpf, password: pin });
  expect(first).toMatchObject({ status: 200, body: { organization: 'Clínica Exemplo' } });
  expect(await pets(first)).toEqual(['Thor', 'Thor']);

  // Quem sabe o WhatsApp e o CPF, como a equipe que cadastrou, não entra mais nem troca a senha.
  for (const body of [{ document: cpf }, { document: cpf, password: '735190' }]) {
    const attempt = await enter(body);
    expect(attempt).toMatchObject({ status: 200, body: { has_password: true } });
    expect(attempt.tutor.cookies.size).toBe(0);
  }
  expect(await pets(await enter({ password: pin }))).toHaveLength(2);
  expect((await enter({ password: '735190' })).status).toBe(401);
  const { rows: [saved] } = await pool.query('select password_hash from core.customer_passwords where customer_id = $1', [customer]);
  expect(saved.password_hash).toMatch(/^\$2a\$10\$/);
  const sheet = async () => (await staff.call('POST', '/api/exams/customer', { id: customer })).body;
  expect(await sheet()).toMatchObject({ hasPassword: true });
  expect(JSON.stringify(await sheet())).not.toContain('$2a$');

  // Cadastro novo em outra clínica: a senha que ele já usa passa a valer lá também.
  await forgive();
  const { customer_id: nina } = (await other.call('POST', '/api/exams', input(second, { phone, beneficiary_name: 'Nina', document: cpf }))).body;
  const both = await enter({ password: pin });
  expect(both.body.choices).toHaveLength(2);
  expect(both.tutor.cookies.size).toBe(0);
  expect(await pets(await enter({ password: pin, customer: nina }))).toEqual(['Nina']);
  // Escolher um cadastro que não é seu não entra.
  const stranger = (await staff.call('POST', '/api/exams', input(clinic, { phone: '11955557021', document: right }))).body.customer_id;
  expect((await enter({ password: pin, customer: stranger })).status).toBe(401);

  // Esqueceu: a recepção libera, os acessos abertos caem e o CPF volta a valer uma vez.
  expect((await other.call('POST', '/api/customers/password/reset', { id: customer })).status).toBe(404);
  expect((await staff.call('POST', '/api/customers/password/reset', { id: customer })).status).toBe(200);
  expect((await first.tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect(await sheet()).toMatchObject({ hasPassword: false });
  const again = await enter({ document: cpf, password: '735190' });
  expect(await pets(again)).toEqual(['Thor', 'Thor']);

  // Registrar de novo com outro CPF não troca; corrigir troca, encerra quem entrou e apaga a senha.
  await staff.call('POST', '/api/exams', input(clinic, { phone, beneficiary_name: 'Luna', document: right }));
  expect((await again.tutor.call('GET', '/api/portal/exams')).status).toBe(200);
  expect((await other.call('POST', '/api/customers/document', { id: customer, document: right })).status).toBe(404);
  expect((await staff.call('POST', '/api/customers/document', { id: customer, document: right })).status).toBe(200);
  expect((await again.tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  expect((await enter({ password: '735190' })).status).toBe(401);
  await forgive();
  expect((await enter({ document: right, password: '735190' })).status).toBe(200);

  // Celular novo com o mesmo CPF: acha o cadastro, só na própria clínica, e troca o número. A senha continua.
  const byCpf = async (who: typeof staff, unit: string, document = right) => (await who.call('POST', '/api/exams/customers', { document, unit_id: unit })).body;
  expect((await byCpf(staff, clinic.unit)).map((item: { id: string; phone: string }) => [item.id === customer, item.phone])).toEqual(expect.arrayContaining([[true, phone]]));
  expect(await byCpf(other, second.unit)).toEqual([]);
  expect((await other.call('POST', '/api/customers/phone', { id: customer, phone: '11955557029' })).status).toBe(404);
  expect((await staff.call('POST', '/api/customers/phone', { id: customer, phone: '11955557029' })).status).toBe(200);
  expect((await enter({ password: '735190' })).status).toBe(401);
  expect((await enter({ password: '735190', phone: '11955557029' })).status).toBe(200);
  await staff.call('POST', '/api/customers/phone', { id: customer, phone });

  // Acertar o CPF entre os palpites não zera a conta de erros.
  await forgive();
  for (let tries = 0; tries < 5; tries++) {
    expect((await enter({ password: `60318${tries}` })).status).toBe(401);
    if (tries < 4) expect((await enter({ document: right })).body).toEqual({ has_password: true });
  }
  expect([(await enter({ password: '735190' })).status, (await enter({ document: right })).status]).toEqual([429, 429]);
});

test('cinco erros travam o celular, mesmo com o código certo e mesmo sem cadastro', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const phone = '11955557010';
  const id = (await call('POST', '/api/exams', input(clinic, { phone }))).body.exams[0].id as string;
  const { entry, code } = (await call('POST', '/api/exams/link', { id })).body as { entry: string; code: string };
  const wrong = entry === '000000' ? '000001' : '000000';
  for (const number of [phone, '11955557011']) {
    const results = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/api/portal/enter', { phone: number, password: wrong })));
    expect(results.map(({ status }) => status).sort()).toEqual([401, 401, 401, 401, 401, 429, 429, 429]);
  }
  expect(await call('POST', '/api/portal/enter', { phone, password: entry })).toMatchObject({ status: 429, body: { error: expect.stringContaining('de novo em 15 minutos') } });
  // Vinte erros em um dia travam por mais tempo, contado do mais antigo deles.
  await pool.query("update core.code_attempts set tried_at = now() - interval '20 hours'");
  await pool.query('insert into core.code_attempts select phone_hash, tried_at from core.code_attempts, generate_series(1, 3)');
  expect((await call('POST', '/api/portal/enter', { phone, password: entry })).body.error).toContain('de novo em 4 horas');
  await pool.query('delete from core.code_attempts');
  await pool.query("insert into core.code_attempts select sha256($1::bytea), now() - interval '10 minutes' from generate_series(1, 5)", [phone]);
  expect((await call('POST', '/api/portal/enter', { phone, password: entry })).body.error).toContain('de novo em 5 minutos');
  // O link não depende disso.
  expect((await call('POST', '/api/portal/open', { code })).status).toBe(200);
  await pool.query("update core.code_attempts set tried_at = tried_at - interval '16 minutes'");
  expect((await call('POST', '/api/portal/enter', { phone, password: entry })).status).toBe(200);
});

test('médico que só vê os próprios exames envia o link sem o código', async () => {
  const clinic = await createClinic(pool, ['exams.view', 'exams.register', 'core.links']);
  const { call, signIn } = browser(clinic);
  await signIn();
  const id = (await call('POST', '/api/exams', input(clinic, { phone: '11955557020' }))).body.exams[0].id as string;
  expect((await call('POST', '/api/exams/link', { id })).body).toMatchObject({ entry: null });
  expect((await call('POST', '/api/exams/link', { id, renew: true })).status).toBe(403);
  expect((await pool.query('select 1 from core.customer_codes where organization_id = $1', [clinic.org])).rowCount).toBe(0);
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

test('administra unidades, equipe e exames sem ninguém ficar sem administração', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const north = (await call('POST', '/api/settings/units', { name: 'Unidade Norte' })).body.id as string;
  expect((await call('POST', '/api/settings/units', { name: 'unidade  norte' })).status).toBe(409);
  await call('POST', '/api/settings/units', { id: north, name: 'Unidade Norte', active: false });
  expect((await call('POST', '/api/settings/units', { id: clinic.unit, name: 'Unidade Centro', active: false })).status).toBe(400);
  await call('POST', '/api/settings/units', { id: north, name: 'Unidade Norte', active: true });
  expect((await call('POST', '/api/settings/units', { id: other.unit, name: 'Invasão' })).status).toBe(403);

  const person = { login: 'recepcao', password: 'provisoria-1', name: 'Recepção', allUnits: false, unitIds: [north], permissions: ['exams.view', 'exams.register'] };
  expect((await call('POST', '/api/settings/people', { ...person, permissions: ['tudo'] })).status).toBe(400);
  expect((await call('POST', '/api/settings/people', { ...person, unitIds: [other.unit] })).status).toBe(400);
  const added = await call('POST', '/api/settings/people', person);
  expect(added.status).toBe(200);
  expect((await call('POST', '/api/settings/people', person)).status).toBe(409);

  // Com a senha provisória, a pessoa só consegue criar a dela. Depois enxerga só a unidade dela.
  expect((await signIn(person.password, person.login)).body).toMatchObject({ login: 'recepcao', mustChangePassword: true });
  expect((await call('GET', '/api/exams')).status).toBe(403);
  for (const password of ['curta', person.password]) expect((await call('POST', '/api/password/change', { password })).status).toBe(400);
  expect((await call('POST', '/api/password/change', { password: 'senha-da-recepcao' })).status).toBe(200);
  expect((await call('GET', '/api/session')).body.mustChangePassword).toBe(false);
  expect((await call('GET', '/api/session')).body.organizations).toMatchObject([{ person: 'Recepção', units: [{ id: north }] }]);
  for (const path of ['/api/settings', '/api/exams/settings']) expect((await call('GET', path)).status).toBe(403);
  for (const path of ['organization', 'units', 'people', 'people/password', 'people/remove']) expect((await call('POST', `/api/settings/${path}`, { ...person, id: clinic.user })).status).toBe(403);
  for (const path of ['types', 'professionals', 'laboratories', 'holidays', 'hand-over']) expect((await call('POST', `/api/exams/settings/${path}`, { name: 'X', days: 1, day: '2027-01-01' })).status).toBe(403);

  await signIn();
  const me = { id: clinic.user, name: 'Eu', allUnits: true, unitIds: [], permissions: ['exams.view', 'core.manage'] };
  expect((await call('POST', '/api/settings/people', { ...me, permissions: ['exams.view'] })).status).toBe(400);
  expect((await call('POST', '/api/settings/people', { ...me, active: false })).status).toBe(400);
  expect((await call('POST', '/api/settings/people', { ...me, id: other.user })).status).toBe(403);
  expect((await call('POST', '/api/settings/people', { ...person, login: undefined, id: added.body.id, active: false })).status).toBe(200);
  expect((await call('GET', '/api/settings')).body).toMatchObject({ shareCustomers: true, people: [{ email: `${clinic.user}@exemplo.test` }, { email: 'recepcao@equipe.fluy.invalid', active: false, signedIn: true }] });
  await call('POST', '/api/settings/organization', { name: 'Clínica Nova', brandColor: '#00ad8c', shareCustomers: false });
  expect((await call('GET', '/api/session')).body.organizations).toMatchObject([{ name: 'Clínica Nova', brandColor: '#00ad8c' }]);
  expect((await call('POST', '/api/settings/organization', { name: 'Clínica', brandColor: 'verde' })).status).toBe(400);
  expect((await signIn('senha-da-recepcao', person.login)).body.organizations).toEqual([]);
});

test('tipos, prazos, feriados e quem faz exame valem no registro seguinte', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const { body: { exams: [first] } } = await call('POST', '/api/exams', input(clinic, { performed_on: '2026-12-22' }));
  await call('POST', '/api/exams/settings/types', { id: clinic.radiography, name: 'Radiografia', days: 2, businessDays: true });
  await call('POST', '/api/exams/settings/holidays', { day: '2026-12-25', description: 'Natal' });
  const second = await call('POST', '/api/exams', input(clinic, { performed_on: '2026-12-22', confirm_repeated: true }));
  // Dois dias úteis depois de 22/12: 23 e 24. O exame anterior continua com um dia.
  expect([first.due_on, second.body.exams[0].due_on]).toEqual(['2026-12-23', '2026-12-24']);
  await call('POST', '/api/exams/settings/types', { id: clinic.radiography, name: 'Radiografia', days: 3, businessDays: true });
  const third = await call('POST', '/api/exams', input(clinic, { performed_on: '2026-12-22', confirm_repeated: true }));
  expect(third.body.exams[0].due_on).toBe('2026-12-28');
  await call('POST', '/api/exams/settings/holidays', { day: '2026-12-25', remove: true });
  expect((await call('POST', '/api/exams/settings/types', { name: 'hemograma', days: 1 })).status).toBe(409);
  expect((await call('POST', '/api/exams/settings/types', { name: 'Ultrassom', days: -1 })).status).toBe(400);

  // Um profissional sem conta passa a ser da pessoa quando ela entra na equipe com o mesmo nome.
  const lucas = (await call('POST', '/api/exams/settings/professionals', { name: 'Dr. Lucas' })).body.id;
  const user = (await call('POST', '/api/settings/people', { login: 'lucas@exemplo.test', password: 'provisoria-1', name: 'Dr. Lucas', allUnits: true, unitIds: [], permissions: ['exams.view'] })).body.id;
  expect((await call('POST', '/api/exams/settings/professionals', { name: 'Dr. Lucas', userId: user })).body.id).toBe(lucas);
  await call('POST', '/api/exams/settings/laboratories', { name: 'Laboratório Exemplo' });
  expect((await call('GET', '/api/exams/settings')).body).toMatchObject({
    types: [{ name: 'Hemograma' }, { name: 'Radiografia', days: 3, businessDays: true }],
    professionals: [{ name: 'Dr. Lucas', userId: user }, { name: 'Dra. Exemplo', userId: clinic.user }], laboratories: [{ name: 'Laboratório Exemplo' }],
  });
  await call('POST', '/api/exams/settings/holidays', { day: '2026-12-25', works: true, description: 'Natal' });
  const { holidays } = (await call('GET', '/api/exams/settings')).body;
  expect(holidays.find((item: { day: string }) => item.day === '2026-12-25')).toEqual({ day: '2026-12-25', description: 'Natal', national: true, works: true });
  expect(holidays.filter((item: { national: boolean }) => !item.national)).toEqual([]);
});

test('esqueci a senha responde igual com ou sem conta', async () => {
  const { call, auth } = browser(await createClinic(pool));
  const known = await call('POST', '/api/password/forgot', { email: 'equipe@exemplo.test' });
  expect(await call('POST', '/api/password/forgot', { email: 'ninguem@exemplo.test' })).toEqual(known);
  // Conta com usuário não tem e-mail; a resposta é a mesma.
  expect(await call('POST', '/api/password/forgot', { email: 'recepcao' })).toEqual(known);
  expect([...auth.mailbox.keys()]).toEqual(['equipe@exemplo.test']);
  const code = auth.mailbox.get('equipe@exemplo.test')!;
  expect((await call('POST', '/api/password', { code, password: 'curta' })).status).toBe(400);
  expect((await call('POST', '/api/password', { code, password: 'senha-nova-1' })).status).toBe(200);
  expect((await call('POST', '/api/password', { code, password: 'senha-nova-1' })).status).toBe(400);
});

test('resultado enviado sai da lista de pendências e mostra quando o tutor abriu', async () => {
  const clinic = await createClinic(pool), files = fakeFiles();
  const { call, signIn } = browser(clinic, clinic.org, files);
  await signIn();
  await call('POST', '/api/settings/units', { id: clinic.unit, name: 'Unidade Centro', phone: '(11) 5555-0100' });
  const publish = async (pet: string, phone: string) => {
    const { id } = (await call('POST', '/api/exams', input(clinic, { beneficiary_name: pet, phone }))).body.exams[0];
    const report = (await call('POST', `/api/exams/reports?exam=${id}`, '%PDF-1.4\n%%EOF')).body.id;
    expect((await call('POST', '/api/exams/publish', { id, version: 1, report })).status).toBe(200);
    return id as string;
  };
  const unseen = async () => ((await call('GET', '/api/exams/published')).body as Panel['exams']).filter((exam) => !exam.seenAt).map((exam) => exam.pet).sort();
  const thor = await publish('Thor', '11955550101');
  await publish('Luna', '11955550101');
  const nina = await publish('Nina', '11955550102');
  expect(((await call('GET', '/api/exams')).body as Panel).exams).toEqual([]);
  expect(await unseen()).toEqual(['Luna', 'Nina', 'Thor']);
  // O link mostra todos os resultados do tutor: um aviso vale para os dois pets.
  expect((await call('POST', '/api/exams/notified', { id: thor })).status).toBe(200);
  const { code } = (await call('POST', '/api/exams/link', { id: nina })).body;
  const tutor = browser(clinic, undefined, files);
  await tutor.call('POST', '/api/portal/open', { code });
  expect((await tutor.call('GET', '/api/portal/exams')).body.exams).toMatchObject([{ pet: 'Nina', unit_phone: '1155550100', opened: false }]);
  // Abrir a página ainda não é ver o resultado.
  expect(await unseen()).toEqual(['Luna', 'Nina', 'Thor']);
  const { report_id: report } = (await tutor.call('GET', '/api/portal/exams')).body.exams[0];
  expect((await tutor.call('GET', `/api/portal/files?id=${report}`)).status).toBe(200);
  expect((await tutor.call('GET', '/api/portal/exams')).body.exams).toMatchObject([{ pet: 'Nina', opened: true, revised: false }]);
  expect(await unseen()).toEqual(['Luna', 'Thor']);
  const sent = (await call('GET', '/api/exams/published')).body as Panel['exams'];
  expect(sent.map((exam) => [exam.pet, !!exam.notifiedAt, !!exam.seenAt]).sort()).toEqual([['Luna', true, false], ['Nina', false, true], ['Thor', true, false]]);

  // Link que já valeu mostra como falar com a clínica; código inventado não mostra nada.
  await call('POST', '/api/exams/phone', { id: nina, phone: '11955550103' });
  const expired = await tutor.call('POST', '/api/portal/open', { code });
  expect(expired).toMatchObject({ status: 404, body: { details: { contacts: [{ unit: 'Unidade Centro', phone: '1155550100' }] } } });
  expect((await tutor.call('POST', '/api/portal/open', { code: 'a'.repeat(43) })).body.details).toBeUndefined();
});

test('troca de senha e de usuário só para quem é da equipe e só desta clínica', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const admin = browser(clinic), { call } = admin;
  await admin.signIn();
  const person = { login: 'Ana.Lima', password: 'provisoria-1', name: 'Dra. Ana', allUnits: true, unitIds: [], permissions: ['exams.view'] };
  for (const wrong of [{ login: 'ana lima' }, { login: 'ana@equipe.fluy.invalid' }, { password: 'curta' }]) expect((await call('POST', '/api/settings/people', { ...person, ...wrong })).status).toBe(400);
  const { id } = (await call('POST', '/api/settings/people', person)).body;
  expect((await call('POST', '/api/settings/people', { ...person, name: 'Outra Ana' })).status).toBe(409);

  // A troca pela administração derruba a sessão aberta e volta a exigir uma senha própria.
  const as = async (login: string, password: string) => (await call('POST', '/api/session', { login, password })).status;
  const reset = { id, password: 'provisoria-2' };
  expect((await call('POST', '/api/settings/people/password', reset)).status).toBe(200);
  expect((await call('POST', '/api/settings/people/password', { ...reset, id: clinic.user })).status).toBe(400);
  expect((await call('POST', '/api/settings/people/password', { ...reset, id: other.user })).status).toBe(403);
  expect((await call('POST', '/api/settings/people', { ...person, id, login: 'ana.souza' })).status).toBe(200);
  expect((await call('POST', '/api/settings/people', { ...person, id, login: `${other.user}@exemplo.test` })).status).toBe(409);
  expect((await call('POST', '/api/settings/people', { ...person, id, login: 'ana.souza' })).status).toBe(200);

  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Dra. Ana')", [other.org, id]);
  expect((await call('POST', '/api/settings/people/password', reset)).status).toBe(400);
  expect((await call('POST', '/api/settings/people', { ...person, id, login: 'ana.outra' })).status).toBe(400);

  expect(await as('ana.lima', 'provisoria-2')).toBe(401);
  expect(await as('ANA.SOUZA', 'provisoria-1')).toBe(401);
  expect(await as('ANA.SOUZA', 'provisoria-2')).toBe(200);
  expect((await call('GET', '/api/session')).body).toMatchObject({ login: 'ana.souza', mustChangePassword: true });
});

test('a própria pessoa troca a senha com a atual, e os outros aparelhos saem', async () => {
  const { auth, call, signIn, cookies } = browser(await createClinic(pool));
  await signIn();
  const phone = [...cookies];
  await signIn();
  expect((await call('POST', '/api/password/change', { password: 'senha-nova-1' })).status).toBe(400);
  expect((await call('POST', '/api/password/change', { current: 'errada', password: 'senha-nova-1' })).status).toBe(400);
  auth.expire();
  // A recusa não gasta a sessão renovada.
  expect((await call('POST', '/api/password/change', { current: 'senha-ficticia', password: 'senha-ficticia' })).status).toBe(400);
  expect((await call('POST', '/api/password/change', { current: 'senha-ficticia', password: 'senha-nova-1' })).status).toBe(200);
  expect((await call('GET', '/api/exams')).status).toBe(200);
  cookies.clear();
  for (const [name, value] of phone) cookies.set(name, value);
  expect((await call('GET', '/api/exams')).status).toBe(401);
  expect((await signIn()).status).toBe(401);
  expect((await signIn('senha-nova-1')).status).toBe(200);
});

test('apagar alguém passa os exames em aberto, guarda o histórico e libera usuário e nome', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const person = { login: 'lucas', password: 'provisoria-1', name: 'Dr. Lucas', allUnits: true, unitIds: [], permissions: ['exams.view'] };
  const hire = async () => {
    const { id } = (await call('POST', '/api/settings/people', person)).body;
    return { id, professional: (await call('POST', '/api/exams/settings/professionals', { name: person.name, userId: id })).body.id as string };
  };
  const { id, professional } = await hire();
  const open = (await call('POST', '/api/exams', input(clinic, { professional_id: professional }))).body.exams[0].id as string;
  const cancelled = (await call('POST', '/api/exams', input(clinic, { professional_id: professional, beneficiary_name: 'Luna' }))).body.exams[0].id as string;
  await call('POST', '/api/exams/change', { id: cancelled, version: 1, command: { kind: 'cancel', reason: 'Teste' } });
  expect((await call('GET', '/api/exams/settings')).body.professionals).toContainEqual({ id: professional, name: 'Dr. Lucas', userId: id, active: true, open: 1 });

  expect((await call('POST', '/api/exams/settings/hand-over', { from: professional, to: other.professional })).status).toBe(400);
  expect((await call('POST', '/api/exams/settings/hand-over', { from: professional, to: professional })).status).toBe(400);
  expect((await call('POST', '/api/exams/settings/hand-over', { from: other.professional, to: clinic.professional })).body).toEqual({ moved: 0 });
  expect((await call('POST', '/api/exams/settings/hand-over', { from: professional, to: clinic.professional })).body).toEqual({ moved: 1 });
  const { rows } = await pool.query('select id, professional_id, version::int from exams.exams where id = any ($1)', [[open, cancelled]]);
  expect(rows).toEqual(expect.arrayContaining([{ id: open, professional_id: clinic.professional, version: 2 }, { id: cancelled, professional_id: professional, version: 2 }]));

  for (const wrong of [clinic.user, other.user]) expect((await call('POST', '/api/settings/people/remove', { id: wrong })).status).toBe(wrong === clinic.user ? 400 : 403);
  expect((await call('POST', '/api/settings/people/remove', { id })).status).toBe(200);
  expect((await call('POST', '/api/settings/people/remove', { id })).status).toBe(403);
  expect((await call('GET', '/api/settings')).body.people).toHaveLength(1);
  expect((await call('GET', '/api/exams/settings')).body.professionals).toHaveLength(1);
  expect((await signIn(person.password, person.login)).status).toBe(401);

  // Outra pessoa com o mesmo nome e usuário começa do zero, sem ver o que era de quem saiu.
  await signIn();
  const next = await hire();
  expect([next.id === id, next.professional === professional]).toEqual([false, false]);
});

test('aviso diário vai uma vez por dia, só para quem tem pendência, e tenta de novo se falhar', async () => {
  await pool.query('update core.organizations set active = false');
  const clinic = await createClinic(pool), idle = await createClinic(pool);
  const { services } = browser(clinic);
  const { rows: [{ past }] } = await pool.query("select ((now() at time zone 'America/Sao_Paulo')::date - 9)::text as past");
  const colleague = randomUUID();
  await pool.query("insert into exams.professionals (organization_id, id, name) values ($1, $2, 'Dr. Lucas')", [clinic.org, colleague]);
  const { call, signIn } = browser(clinic);
  await signIn();
  await call('POST', '/api/exams', input(clinic, { performed_on: past, customer_name: 'Maria Oliveira' }));
  await call('POST', '/api/exams', input(clinic, { performed_on: past, beneficiary_name: 'Luna', professional_id: colleague }));
  await call('POST', '/api/exams', input(clinic, { beneficiary_name: 'Fred' }));
  // Laboratório é responsável: o aviso vai para quem registrou.
  const lab = (await call('POST', '/api/exams/settings/laboratories', { name: 'Laboratório Exemplo' })).body.id;
  await call('POST', '/api/exams', input(clinic, { performed_on: past, beneficiary_name: 'Mel', professional_id: undefined, laboratory_id: lab }));
  const undone = (await call('POST', '/api/exams', input(clinic, { beneficiary_name: 'Nina', performed_on: null }))).body.exams[0].id;
  await pool.query('update exams.exams set scheduled_on = $2 where id = $1', [undone, past]);
  const ready = (await call('POST', '/api/exams', input(clinic, { beneficiary_name: 'Bento' }))).body.exams[0].id;
  const report = (await call('POST', `/api/exams/reports?exam=${ready}`, '%PDF-1.4\n%%EOF')).body.id;
  await call('POST', '/api/exams/publish', { id: ready, version: 1, report });
  const mails: { to: string; subject: string; text: string }[] = [];
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await sendDailyNotices(services, async () => { throw new Error('fora do ar'); }, 'https://fluy.test')).toBe(0);
  errors.mockRestore();
  expect(await sendDailyNotices(services, async (mail) => { mails.push(mail); }, 'https://fluy.test')).toBe(1);
  expect(await sendDailyNotices(services, async (mail) => { mails.push(mail); }, 'https://fluy.test')).toBe(0);
  expect(mails).toHaveLength(1);
  expect(mails[0]).toMatchObject({ to: `${clinic.user}@exemplo.test`, subject: 'Clínica Exemplo: 2 resultados atrasados e 1 exame para confirmar' });
  expect(mails[0]!.text).toMatch(/Atrasados:\n- Mel.*\n- Thor.*Já foi feito\?\n- Nina.*Dr\. Lucas, 1 atrasado:\n- Luna/s);
  expect(mails[0]!.text).not.toMatch(/Maria|95555|Fred|Bento|avisar/);
  expect(idle.org).not.toBe(clinic.org);
});

test('"Já foi feito" pode ser desfeito só enquanto for a última mudança', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  const session = (await signIn()).body as Session;
  expect(session.user).toBe(clinic.user);
  await call('POST', '/api/exams', input(clinic, { performed_on: null }));
  const read = async () => (await call('GET', '/api/exams')).body as Panel;
  const { today, exams: [before] } = await read();
  const perform = async (version: number) => (await call('POST', '/api/exams/change', { id: before!.id, version, command: { kind: 'perform', date: today } })).body.version as number;
  const undo = (version: number) => call('POST', '/api/exams/undo', { id: before!.id, version });
  expect((await undo(1)).status).toBe(400);
  expect(await perform(1)).toBe(2);
  expect((await undo(1)).body.code).toBe('stale');
  expect((await undo(2)).body).toEqual({ version: 3 });
  expect((await read()).exams[0]).toEqual({ ...before, version: 3 });
  const { rows } = await pool.query("select action from core.audit_events where entity_id = $1 order by created_at", [before!.id]);
  expect(rows.map((row) => row.action).slice(-2)).toEqual(['perform', 'perform_undone']);
  // Outra mudança depois, ou um laudo já enviado, impede desfazer.
  await perform(3);
  await call('POST', '/api/exams/change', { id: before!.id, version: 4, command: { kind: 'reschedule', date: today } });
  expect((await undo(5)).body.error).toContain('Não dá mais para desfazer');
  await pool.query("delete from core.audit_events where entity_id = $1 and action = 'reschedule'", [before!.id]);
  expect((await call('POST', `/api/exams/reports?exam=${before!.id}`, '%PDF-1.7 laudo %%EOF')).status).toBe(200);
  expect((await undo(5)).status).toBe(400);
  await pool.query("delete from core.membership_permissions where user_id = $1 and permission = 'exams.manage'", [clinic.user]);
  expect((await undo(5)).body.code).toBe('denied');
});

test('busca acha qualquer situação, por nome ou celular, sem mostrar exame de colega', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const add = async (extra: object) => (await call('POST', '/api/exams', input(clinic, extra))).body.exams[0].id as string;
  const thor = await add({ beneficiary_name: 'Thór', customer_name: 'João Mendes' });
  const luna = await add({ beneficiary_name: 'Luna', phone: '11955550202', type_ids: [clinic.bloodTest], performed_on: null });
  await call('POST', '/api/exams/change', { id: luna, version: 1, command: { kind: 'cancel', reason: 'Desistiu' } });
  const report = (await call('POST', `/api/exams/reports?exam=${thor}`, '%PDF-1.7 laudo %%EOF')).body.id;
  expect((await call('POST', '/api/exams/publish', { id: thor, version: 1, report })).status).toBe(200);
  await call('POST', '/api/exams/notified', { id: thor });
  expect((await call('GET', '/api/exams')).body.exams).toEqual([]);
  expect((await call('GET', '/api/exams')).body.types.map((type: { uses: number }) => type.uses)).toEqual([1, 1]);
  const search = async (term: string) => (await call('POST', '/api/exams/search', { term })).body.exams?.map((exam: { id: string; stage: string }) => [exam.id, exam.stage]);
  for (const term of ['thor', 'JOAO radio', '95555-0101', '(11) 95555 0101']) expect(await search(term), term).toEqual([[thor, 'published']]);
  expect(await search('hemograma')).toEqual([[luna, 'cancelled']]);
  for (const term of ['thor hemograma', '%', '__', '0303']) expect(await search(term) ?? [], term).toEqual([]);
  expect((await call('POST', '/api/exams/search', { term: 'a' })).status).toBe(400);
  // O exame passa a ser de outra pessoa, e esta deixa de ver os dos colegas.
  const other = randomUUID(), professional = randomUUID();
  await pool.query('insert into auth.users values ($1)', [other]);
  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Dr. Bruno')", [clinic.org, other]);
  await pool.query("insert into exams.professionals (organization_id, id, name) values ($1, $2, 'Dr. Bruno')", [clinic.org, professional]);
  await pool.query('update exams.exams set created_by = $2, professional_id = $3, performer_professional_id = $3 where id = $1', [thor, other, professional]);
  expect(await search('thor')).toHaveLength(1);
  await pool.query("delete from core.membership_permissions where user_id = $1 and permission = 'exams.view_all'", [clinic.user]);
  expect(await search('thor')).toEqual([]);
  expect(await search('luna')).toHaveLength(1);
});

test('recepção registra os contatos, vê os retornos e cobra os atrasados', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  const add = async (extra: object = {}) => (await call('POST', '/api/exams', input(clinic, extra))).body.exams[0].id as string;
  const publish = async (id: string) => {
    const report = (await call('POST', `/api/exams/reports?exam=${id}`, '%PDF-1.4\n%%EOF')).body.id;
    expect((await call('POST', '/api/exams/publish', { id, version: 1, report })).status).toBe(200);
  };
  const reception = async () => (await call('GET', '/api/exams/reception')).body as Reception;
  const thor = await add(), nina = await add({ beneficiary_name: 'Nina', phone: '11955550102' });
  expect((await reception()).exams).toEqual([]);
  await publish(thor);
  await pool.query('update exams.exams set requested_on = requested_on - 9, performed_on = performed_on - 9, original_due_on = due_on - 5, due_on = due_on - 5 where id = $1', [nina]);
  const { today, exams } = await reception();
  expect(exams.map((exam) => [exam.pet, exam.stage, exam.lastContact, exam.lastChase])).toEqual([['Nina', 'processing', null, null]]);

  expect((await call('POST', '/api/exams/chase', { exams: [nina] })).status).toBe(200);
  expect((await call('POST', '/api/exams/chase', { exams: [nina, randomUUID()] })).status).toBe(403);
  expect((await call('POST', '/api/exams/chase', { exams: [] })).status).toBe(400);
  expect((await call('POST', '/api/exams/contacts', { exam: thor, kind: 'no_answer', note: ' Caixa postal ', followUpOn: today })).status).toBe(200);
  for (const wrong of [{ exam: thor, kind: 'chased' }, { exam: thor, kind: 'spoke', followUpOn: '2020-01-01' }]) expect((await call('POST', '/api/exams/contacts', wrong)).status).toBe(400);
  const later = (await reception()).exams;
  expect(later.find((exam) => exam.id === nina)).toMatchObject({ lastContact: null, lastChase: { kind: 'chased', by: 'Pessoa Exemplo' } });
  expect(later.find((exam) => exam.id === thor)).toMatchObject({ notifiedAt: null, lastContact: { kind: 'no_answer', note: 'Caixa postal', followUpOn: today } });

  await call('POST', '/api/exams/contacts', { exam: thor, kind: 'notified', note: 'Por telefone' });
  expect(((await call('GET', '/api/exams')).body as Panel).exams.map((exam) => exam.pet)).toEqual(['Nina']);
  await call('POST', '/api/exams/notified', { id: thor });

  const id = later.find((exam) => exam.id === thor)!.customerId;
  const file = (await call('POST', '/api/exams/customer', { id })).body as CustomerFile;
  expect(file).toMatchObject({ name: null, phone: '11955550101', exams: [{ id: thor }] });
  expect(file.contacts.map((item) => [item.kind, item.note])).toEqual([['notified', null], ['notified', 'Por telefone'], ['no_answer', 'Caixa postal']]);
  expect((await call('POST', '/api/exams/customer/name', { id, version: file.version, name: ' Maria Oliveira ' })).status).toBe(200);
  expect((await call('POST', '/api/exams/customer/name', { id, version: file.version, name: 'Outra' })).body.code).toBe('stale');
  expect((await call('POST', '/api/exams/customer', { id })).body.name).toBe('Maria Oliveira');
  // A ficha diz só se há CPF, nunca qual é.
  expect(file.hasDocument).toBe(false);
  expect((await call('POST', '/api/customers/document', { id, document: '529.982.247-25' })).status).toBe(200);
  const withDocument = (await call('POST', '/api/exams/customer', { id })).body;
  expect(withDocument.hasDocument).toBe(true);
  expect(JSON.stringify(withDocument)).not.toContain('52998224725');
});

test('o WhatsApp da equipe só chega a quem administra ou cobra', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const { call, signIn } = browser(clinic), outsider = browser(other);
  await signIn(); await outsider.signIn();
  const me = { id: clinic.user, name: 'Dra. Exemplo', allUnits: true, unitIds: [], permissions: allPermissions };
  const save = (phone?: string) => call('POST', '/api/settings/people', { ...me, phone });
  const stored = async () => (await call('GET', '/api/settings')).body.people[0].phone;
  const phones = async () => (await call('GET', '/api/exams/reception')).body.phones;
  const { exams: [exam] } = (await call('POST', '/api/exams', input(clinic))).body;
  expect(await stored()).toBeNull();
  expect((await save('123')).status).toBe(400);
  expect((await save('(11) 95555-0900')).status).toBe(200);
  // Salvar sem mandar o campo não apaga o número.
  expect((await save()).status).toBe(200);
  expect(await stored()).toBe('11955550900');
  expect(await phones()).toEqual({});
  await pool.query('update exams.exams set requested_on = requested_on - 9, performed_on = performed_on - 9, original_due_on = due_on - 5, due_on = due_on - 5 where id = $1', [exam.id]);
  expect(await phones()).toEqual({ [`professional:${clinic.professional}`]: '11955550900' });
  expect((await outsider.call('GET', '/api/exams/reception')).body.phones).toEqual({});
  expect((await outsider.call('POST', '/api/settings/people', { ...me, phone: '11955550901' })).status).toBe(403);
  for (const path of ['/api/session', '/api/exams']) expect(JSON.stringify((await call('GET', path)).body)).not.toContain('11955550900');
  expect(JSON.stringify((await pool.query('select * from core.audit_events where entity_id = $1', [clinic.user])).rows)).not.toContain('11955550900');

  // Quem vê todos os exames mas não cobra fica sem o número.
  await pool.query("delete from core.membership_permissions where user_id = $1 and permission = 'core.links'", [clinic.user]);
  expect(await phones()).toEqual({});
  expect((await save('')).status).toBe(200);
  expect(await stored()).toBeNull();
  await save('11955550900');
  await pool.query('update core.memberships set active = false, removed_at = now() where user_id = $1', [clinic.user]);
  expect((await pool.query('select 1 from core.member_phones where user_id = $1', [clinic.user])).rowCount).toBe(0);
});

test('contatos seguem o exame: outra clínica e colega sem acesso não veem', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), viewer = await createClinic(pool, ['exams.view', 'exams.register']);
  const mine = browser(clinic), outsider = browser(other), limited = browser(viewer);
  await mine.signIn(); await outsider.signIn(); await limited.signIn();
  const { exams: [exam], customer_id: id } = (await mine.call('POST', '/api/exams', input(clinic))).body;
  await mine.call('POST', '/api/exams/contacts', { exam: exam.id, kind: 'spoke', note: 'Quer buscar impresso' });
  expect((await outsider.call('POST', '/api/exams/customer', { id })).status).toBe(404);
  expect((await outsider.call('POST', '/api/exams/contacts', { exam: exam.id, kind: 'spoke' })).status).toBe(403);
  expect((await outsider.call('POST', '/api/exams/chase', { exams: [exam.id] })).status).toBe(403);
  expect((await limited.call('GET', '/api/exams/reception')).status).toBe(403);
  // O exame passa a ser de um colega: quem só vê os próprios perde o exame e o que foi conversado sobre ele.
  const colleague = randomUUID(), professional = randomUUID();
  await pool.query('insert into auth.users values ($1)', [colleague]);
  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Dr. Bruno')", [clinic.org, colleague]);
  await pool.query("insert into exams.professionals (organization_id, id, name) values ($1, $2, 'Dr. Bruno')", [clinic.org, professional]);
  await pool.query('update exams.exams set created_by = $2, professional_id = $3, performer_professional_id = $3 where id = $1', [exam.id, colleague, professional]);
  expect((await mine.call('POST', '/api/exams/customer', { id })).body.contacts).toHaveLength(1);
  await pool.query("delete from core.membership_permissions where user_id = $1 and permission = 'exams.view_all'", [clinic.user]);
  expect((await mine.call('POST', '/api/exams/customer', { id })).status).toBe(404);
  await mine.call('POST', '/api/exams', input(clinic, { customer_id: id, type_ids: [clinic.bloodTest] }));
  expect((await mine.call('POST', '/api/exams/customer', { id })).body).toMatchObject({ exams: [{ type: 'Hemograma' }], contacts: [] });
});

test('imagens saem antes do laudo, e o exame continua cobrando até o laudo sair', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn, services } = browser(clinic);
  await signIn();
  const image = '\x89PNG\r\n\x1a\nimagem';
  const { id, due_on: due } = (await call('POST', '/api/exams', input(clinic))).body.exams[0];
  // Sem laudo e sem imagem não há resultado.
  const empty = (await call('POST', '/api/exams/reports/images-only', { exam: id })).body.id;
  expect((await call('POST', '/api/exams/publish', { id, version: 1, report: empty, pending: true })).status).toBe(400);
  await call('POST', `/api/exams/images?report=${empty}`, image);
  expect((await call('POST', '/api/exams/publish', { id, version: 1, report: empty, pending: true, message: ' Repouso até o laudo. ' })).body).toEqual({ version: 2 });
  // O campo de imagens passa a aparecer só no tipo que já teve imagens.
  expect(((await call('GET', '/api/exams')).body as Panel).types.map((type) => [type.name, type.images])).toEqual([['Hemograma', false], ['Radiografia', true]]);
  await call('POST', '/api/exams/notified', { id });
  const listed = async () => (await call('GET', '/api/exams')).body.exams;
  expect(await listed()).toMatchObject([{ id, stage: 'published', hasReport: false, reportPending: true, message: 'Repouso até o laudo.', dueOn: due }]);
  expect((await call('GET', `/api/exams/files?id=${empty}`)).status).toBe(404);

  // O prazo e a anotação ainda mudam; corrigir e cancelar, não.
  expect((await call('POST', '/api/exams/change', { id, version: 2, command: { kind: 'cancel', reason: 'x' } })).status).toBe(400);
  expect((await call('POST', '/api/exams/change', { id, version: 2, command: { kind: 'reschedule', date: due, note: 'Aguardando o radiologista' } })).status).toBe(200);
  expect(await listed()).toMatchObject([{ note: 'Aguardando o radiologista' }]);

  // Quem sai da clínica passa adiante também o laudo que deve.
  const other = (await call('POST', '/api/exams/settings/professionals', { name: 'Dr. Lucas' })).body.id;
  const handOver = async (from: string, to: string) => asApi(pool, clinic, async (db) => (await db.query('select exams.hand_over($1, $2) as total', [from, to])).rows[0].total);
  expect((await call('GET', '/api/exams/settings')).body.professionals).toContainEqual(expect.objectContaining({ id: clinic.professional, open: 1 }));
  expect(await handOver(clinic.professional, other)).toBe(1);
  expect(await handOver(other, clinic.professional)).toBe(1);

  // O aviso diário cobra o laudo mesmo com o tutor já avisado das imagens.
  await pool.query('update exams.exams set requested_on = requested_on - 9, performed_on = performed_on - 9, original_due_on = original_due_on - 9, due_on = due_on - 9 where id = $1', [id]);
  const mails: string[] = [];
  await sendDailyNotices(services, async ({ text }) => { mails.push(text); }, 'https://fluy.test');
  expect(mails.filter((text) => text.includes('Atrasados:\n- Thor, Radiografia'))).toHaveLength(1);

  const full = (await call('POST', `/api/exams/reports?exam=${id}`, '%PDF-1.7 um %%EOF')).body.id;
  expect((await call('POST', '/api/exams/publish', { id, version: 5, report: full, reason: 'Laudo acrescentado', pending: true })).status).toBe(400);
  expect((await call('POST', '/api/exams/publish', { id, version: 5, report: full, reason: 'Laudo acrescentado' })).status).toBe(200);
  // Resultado completo: sai da lista, e a anotação some.
  expect(await listed()).toEqual([]);
  expect((await call('GET', '/api/exams/published')).body).toMatchObject([{ hasReport: true, reportPending: false, notifiedAt: null, note: null, message: null }]);
  const history = (await call('GET', `/api/exams/history?id=${id}`)).body;
  expect(history.map((event: { action: string }) => event.action)).toEqual(['report_replaced', 'assign', 'assign', 'reschedule', 'notified', 'published', 'registered']);
  expect(history).toMatchObject([{ reason: 'Laudo acrescentado', pending: false }, {}, {}, { note: 'Aguardando o radiologista', person: 'Pessoa Exemplo' }, {}, { pending: true }, {}]);
});

test('tutor recebe o recado e as imagens sem laudo, e nunca a anotação da equipe', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn, files } = browser(clinic);
  await signIn();
  const id = (await call('POST', '/api/exams', input(clinic, { phone: '11955550177' }))).body.exams[0].id;
  await call('POST', '/api/exams/change', { id, version: 1, command: { kind: 'note', note: 'segredo da equipe' } });
  const report = (await call('POST', '/api/exams/reports/images-only', { exam: id })).body.id;
  const picture = (await call('POST', `/api/exams/images?report=${report}`, '\x89PNG\r\n\x1a\nimagem')).body.id;
  await call('POST', '/api/exams/publish', { id, version: 2, report, message: 'Está tudo certo.' });
  const { code } = (await call('POST', '/api/exams/link', { id })).body;
  const tutor = browser(clinic, clinic.org, files);
  expect((await tutor.call('POST', '/api/portal/open', { code })).status).toBe(200);
  const home = (await tutor.call('GET', '/api/portal/exams')).body;
  expect(home.exams).toMatchObject([{ has_report: false, report_pending: false, message: 'Está tudo certo.', image_ids: [picture] }]);
  expect(JSON.stringify(home)).not.toContain('segredo');
  expect((await tutor.call('GET', `/api/portal/files?id=${report}`)).status).toBe(404);
  expect((await tutor.call('GET', `/api/portal/files?id=${picture}`)).status).toBe(200);
});

test('exame passado para um colega chega com quem passou e a anotação; terceiros não veem o histórico', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const colleague = randomUUID(), theirs = randomUUID(), stranger = randomUUID();
  const own = ['exams.view', 'exams.register', 'exams.manage', 'exams.publish'];
  for (const [user, name] of [[colleague, 'Dr. Lucas'], [stranger, 'Dra. Sofia']]) {
    await pool.query('insert into auth.users values ($1, $2)', [user, `${user}@exemplo.test`]);
    await pool.query('insert into core.memberships (organization_id, user_id, display_name, all_units) values ($1, $2, $3, true)', [clinic.org, user, name]);
    await pool.query('insert into core.membership_permissions select $1, $2, p from unnest($3::text[]) p', [clinic.org, user, own]);
  }
  await pool.query("insert into exams.professionals (organization_id, id, name, user_id) values ($1, $2, 'Dr. Lucas', $3)", [clinic.org, theirs, colleague]);
  const owner = browser(clinic), receiver = browser({ ...clinic, user: colleague }), third = browser({ ...clinic, user: stranger }), outsider = browser(other);
  for (const person of [owner, receiver, third, outsider]) await person.signIn();
  const id = (await owner.call('POST', '/api/exams', input(clinic))).body.exams[0].id;
  expect((await owner.call('GET', '/api/exams')).body.exams).toMatchObject([{ handedBy: null }]);
  await owner.call('POST', '/api/exams/change', { id, version: 1, command: { kind: 'assign', professional_id: theirs, note: 'Falta assinar' } });
  expect((await receiver.call('GET', '/api/exams')).body.exams).toMatchObject([{ id, handedBy: 'Pessoa Exemplo', note: 'Falta assinar' }]);
  expect((await receiver.call('GET', `/api/exams/history?id=${id}`)).body).toHaveLength(2);
  for (const person of [third, outsider]) expect((await person.call('GET', `/api/exams/history?id=${id}`)).status).toBe(403);
});

test('a clínica começa com a lista de exames, sem repetir nem mudar o que ela já tinha', async () => {
  const clinic = await createClinic(pool);
  const { call, signIn } = browser(clinic);
  await signIn();
  await pool.query("insert into exams.exam_types (organization_id, name, days, active) values ($1, 'Ultrassom', 9, false), ($1, 'Banho medicinal', 1, true)", [clinic.org]);
  await pool.query('select exams.add_common_types($1)', [clinic.org]);
  await pool.query('select exams.add_common_types($1)', [clinic.org]);
  const { types } = (await call('GET', '/api/exams/settings')).body as { types: { id: string; name: string; days: number; active: boolean; category: string }[] };
  const named = (name: string) => types.filter((type) => type.name === name);
  expect(types.length).toBeGreaterThan(70);
  expect(named('Radiografia')).toMatchObject([{ id: clinic.radiography, days: 1, category: 'imaging' }]);
  expect(named('Ultrassom')).toMatchObject([{ days: 9, active: false, category: 'imaging' }]);
  expect(named('Ultrassom abdominal')).toEqual([]);
  expect(named('Banho medicinal')).toMatchObject([{ category: 'other' }]);

  const saved = named('Banho medicinal')[0]!;
  expect((await call('POST', '/api/exams/settings/types', { ...saved, category: 'skin' })).status).toBe(200);
  expect((await call('POST', '/api/exams/settings/types', { ...saved, category: 'inventada' })).status).toBe(400);
  const panel = (await call('GET', '/api/exams')).body as Panel;
  expect(panel.types.find((type) => type.id === saved.id)).toMatchObject({ category: 'skin', also: '' });
  expect(panel.types.find((type) => type.name === 'Hemograma')!.also).toContain('exame de sangue');

  // Clínica nova, sem nada cadastrado.
  const { rows: [created] } = await pool.query("insert into core.organizations (name) values ('Clínica Nova') returning id");
  await pool.query("insert into core.organization_modules (organization_id, module) values ($1, 'exams')", [created.id]);
  expect((await pool.query('select count(*)::int as total from exams.exam_types where organization_id = $1', [created.id])).rows[0].total).toBe(82);
});

const pdf = '%PDF-1.7\nexemplo\n%%EOF\n';

test('cópia dos dados do tutor: completa, com CPF mascarado, e só para quem vê tudo', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), viewer = await createClinic(pool, ['exams.view', 'exams.register', 'core.customers']);
  const staff = browser(clinic), outsider = browser(other), limited = browser(viewer);
  await staff.signIn(); await outsider.signIn(); await limited.signIn();
  const { customer_id: id, exams: [exam] } = (await staff.call('POST', '/api/exams', input(clinic, { phone: '11955557101', customer_name: 'Maria Oliveira', document: '52998224725' }))).body;
  await staff.call('POST', '/api/exams/contacts', { exam: exam.id, kind: 'spoke', note: 'Quer buscar impresso' });
  await staff.call('POST', '/api/portal/enter', { phone: '11955557101', document: '52998224725', password: '482915' });
  const { status, body } = await staff.call('POST', '/api/exams/customer/export', { id });
  expect(status).toBe(200);
  expect(body as CustomerData).toMatchObject({ organization: 'Clínica Exemplo', name: 'Maria Oliveira', phone: '11955557101', document: '***.***.***-25', pets: ['Thor'],
    exams: [{ pet: 'Thor', type: 'Radiografia', responsible: 'Dra. Exemplo', hasReport: false, images: 0 }], contacts: [{ note: 'Quer buscar impresso' }], entries: [expect.any(String)] });
  expect(JSON.stringify(body)).not.toMatch(/52998224725|\$2a\$/);
  expect((await outsider.call('POST', '/api/exams/customer/export', { id })).status).toBe(403);
  // Quem não vê todos os exames do tutor não leva uma cópia pela metade.
  const mine = (await limited.call('POST', '/api/exams', input(viewer, { phone: '11955557102' }))).body.customer_id;
  expect((await limited.call('POST', '/api/exams/customer/export', { id: mine })).status).toBe(200);
  const colleague = randomUUID(), professional = randomUUID();
  await pool.query('insert into auth.users values ($1)', [colleague]);
  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Dr. Bruno')", [viewer.org, colleague]);
  await pool.query("insert into exams.professionals (organization_id, id, name, user_id) values ($1, $2, 'Dr. Bruno', $3)", [viewer.org, professional, colleague]);
  await pool.query('update exams.exams set professional_id = $2, performer_professional_id = $2, created_by = $3 where customer_id = $1', [mine, professional, colleague]);
  expect((await limited.call('POST', '/api/exams/customer/export', { id: mine })).status).toBe(403);
});

test('apagar um tutor leva tudo dele, inclusive os arquivos, e nada dos outros', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool), desk = await createClinic(pool, ['exams.view', 'exams.view_all', 'exams.register', 'core.customers']);
  const staff = browser(clinic), outsider = browser(other), reception = browser(desk);
  await staff.signIn(); await outsider.signIn(); await reception.signIn();
  const create = async (phone: string, pet: string) => {
    const { customer_id: customer, exams: [exam] } = (await staff.call('POST', '/api/exams', input(clinic, { phone, beneficiary_name: pet, customer_name: `Tutor de ${pet}`, document: '52998224725' }))).body;
    const { id: report } = (await staff.call('POST', `/api/exams/reports?exam=${exam.id}`, pdf)).body;
    expect((await staff.call('POST', '/api/exams/publish', { id: exam.id, version: 1, report })).status).toBe(200);
    await staff.call('POST', '/api/exams/contacts', { exam: exam.id, kind: 'spoke', note: `Sobre ${pet}` });
    await staff.call('POST', '/api/exams/link', { id: exam.id });
    const tutor = browser(clinic, clinic.org, staff.files);
    await tutor.call('POST', '/api/portal/enter', { phone, document: '52998224725', password: '482915' });
    const home = await tutor.call('GET', '/api/portal/exams');
    expect(home.body.exams).toHaveLength(1);
    return { customer, exam: exam.id as string, tutor };
  };
  const gone = await create('11955557201', 'Thor'), kept = await create('11955557202', 'Luna');
  expect(staff.files.stored.size).toBe(2);
  const erase = (who: typeof staff, reason?: string) => who.call('POST', '/api/exams/customer/erase', { id: gone.customer, reason });
  expect([(await erase(outsider, 'x')).status, (await erase(reception, 'x')).status, (await erase(staff, ' ')).status]).toEqual([403, 403, 400]);

  // Se o armazenamento falhar, nada se perde e dá para tentar de novo.
  const { remove } = staff.files;
  staff.files.remove = async () => { throw new Error('fora do ar'); };
  expect((await erase(staff, 'Pedido do tutor')).status).toBe(500);
  expect((await staff.call('POST', '/api/exams/customer', { id: gone.customer })).status).toBe(200);
  staff.files.remove = remove;
  expect((await erase(staff, 'Pedido do tutor')).status).toBe(200);

  expect(staff.files.stored.size).toBe(1);
  expect((await staff.call('POST', '/api/exams/customer', { id: gone.customer })).status).toBe(404);
  expect((await gone.tutor.call('GET', '/api/portal/exams')).status).toBe(401);
  // Nenhuma tabela, inclusive as que forem criadas depois, pode continuar apontando para o tutor ou para o exame.
  const { rows: columns } = await pool.query(`select format('%I.%I', table_schema, table_name) as name, column_name from information_schema.columns
    where table_schema in ('core', 'exams') and column_name in ('customer_id', 'exam_id')`);
  expect(columns.length).toBeGreaterThan(8);
  for (const { name, column_name: column } of columns) {
    const { rowCount } = await pool.query(`select 1 from ${name} where ${column} = any ($1::uuid[])`, [[gone.customer, gone.exam]]);
    expect([name, rowCount]).toEqual([name, 0]);
  }
  const { rows: trail } = await pool.query('select * from core.audit_events where organization_id = $1', [clinic.org]);
  expect(JSON.stringify(trail)).not.toMatch(/Thor|11955557201/);
  expect(trail.find((item) => item.action === 'erased')).toMatchObject({ entity_id: gone.customer, reason: 'Pedido do tutor', metadata: { exams: 1, files: 1 } });
  expect((await kept.tutor.call('GET', '/api/portal/exams')).body.exams).toMatchObject([{ pet: 'Luna' }]);
});

test('a limpeza diária apaga acessos antigos e guarda os recentes, os exames e os arquivos', async () => {
  const clinic = await createClinic(pool);
  const staff = browser(clinic);
  await staff.signIn();
  const { customer_id: id, exams: [exam] } = (await staff.call('POST', '/api/exams', input(clinic, { phone: '11955557301', document: '52998224725' }))).body;
  const enter = (body: object) => staff.call('POST', '/api/portal/enter', { phone: '11955557301', ...body });
  await enter({ document: '52998224725', password: '482915' });
  await pool.query("update core.access_links set created_at = now() - interval '26 months', expires_at = now() - interval '25 months' where customer_id = $1", [id]);
  await pool.query("update core.access_sessions set created_at = now() - interval '26 months', expires_at = now() - interval '25 months' where organization_id = $1", [clinic.org]);
  await pool.query("update core.access_events set created_at = now() - interval '26 months' where organization_id = $1", [clinic.org]);
  await enter({ password: '482915' });
  const count = async (table: string) => (await pool.query(`select 1 from core.${table} where organization_id = $1`, [clinic.org])).rowCount;
  expect([await count('access_links'), await count('access_sessions'), await count('access_events')]).toEqual([2, 2, 2]);
  await purgeExpired(staff.services);
  expect([await count('access_links'), await count('access_sessions'), await count('access_events')]).toEqual([1, 1, 1]);
  expect((await staff.call('GET', '/api/portal/exams')).body.exams).toMatchObject([{ id: exam.id }]);
});

test('muitas tentativas na mesma conta travam mesmo vindo de lugares diferentes', async () => {
  const clinic = await createClinic(pool);
  const staff = browser(clinic);
  const keys: string[] = [];
  staff.services.allowLogin = async (key) => { keys.push(key); return !key.startsWith('account:'); };
  expect(await staff.signIn()).toMatchObject({ status: 429, body: { error: expect.stringContaining('nesta conta') } });
  // O usuário não aparece legível na chave.
  expect(keys.join()).not.toContain('equipe');
});

/** Lugar das cópias, em memória, que confere tamanho e conteúdo como o R2. */
function fakeCopies() {
  const stored = new Map<string, string | Uint8Array>();
  const store: CopyStore = {
    async put(key, body, check) {
      if (body instanceof ReadableStream) throw new Error('Inesperado');
      if (check && (body.length !== check.bytes || createHash('sha256').update(body).digest('hex') !== check.sha256)) throw new Error('Diferente do original');
      stored.set(key, body);
    },
    async keys(prefix) { return [...stored.keys()].filter((key) => key.startsWith(prefix)); },
    async remove(keys) { for (const key of keys) stored.delete(key); },
  };
  return { stored, store };
}

test('cópia de segurança diária: copia, avisa atraso, vence em 30 dias e recupera sem quem foi apagado depois', async () => {
  // Banco próprio: a cópia é de todas as empresas, e os outros testes deixam arquivos sem conteúdo.
  const source = await createDatabase(), target = await createDatabase();
  try {
    const clinic = await createClinic(source.pool), other = await createClinic(source.pool);
    const files = fakeFiles(), staff = browser(clinic, clinic.org, files, source.pool), neighbor = browser(other, other.org, files, source.pool);
    await staff.signIn();
    await neighbor.signIn();
    const publish = async (who: typeof staff, at: Clinic, extra: object) => {
      const { customer_id: customer, exams: [exam] } = (await who.call('POST', '/api/exams', input(at, extra))).body;
      const { id: report } = (await who.call('POST', `/api/exams/reports?exam=${exam.id}`, `%PDF-1.7 ${customer} %%EOF`)).body;
      expect((await who.call('POST', '/api/exams/publish', { id: exam.id, version: 1, report })).status).toBe(200);
      return { customer, report };
    };
    const kept = await publish(staff, clinic, { phone: '11955558801', beneficiary_name: 'Luna', document: '52998224725' });
    const gone = await publish(staff, clinic, { phone: '11955558802', beneficiary_name: 'Bento', document: '11144477735' });
    await publish(neighbor, other, { phone: '11955558803', beneficiary_name: 'Nina "aspas"\\ e\nlinha', document: '52998224725' });
    const health = () => staff.call('GET', '/api/health/backup');
    expect(await health()).toMatchObject({ status: 503, body: { status: 'late' } });

    const { stored, store } = fakeCopies();
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    stored.set(`banco/${day(-31)}.json`, 'vencida').set(`banco/${day(-29)}.json`, 'válida');
    // Um arquivo com defeito não impede o resto, e a falha aparece.
    const [broken] = [...files.stored.keys()], original = files.stored.get(broken!)!;
    files.stored.set(broken!, new Uint8Array(original.length));
    await expect(runBackup(staff.services, store)).rejects.toThrow('1 arquivo(s) sem cópia');
    expect((await store.keys('arquivos/')).length).toBe(2);
    files.stored.set(broken!, original);
    await runBackup(staff.services, store);
    expect((await store.keys('arquivos/')).sort()).toEqual([...files.stored.keys()].map((key) => `arquivos/${key}`).sort());
    expect((await store.keys('banco/')).sort()).toEqual([`banco/${day(-29)}.json`, `banco/${day(0)}.json`]);
    expect(await health()).toMatchObject({ status: 200, body: { status: 'ok' } });
    expect((await staff.call('GET', '/api/settings')).body.backup).toEqual({ copiedAt: expect.any(String), late: false });
    const older = readCopy(stored.get(`banco/${day(0)}.json`) as string);
    // Sessões não voltam, e nenhuma tabela nova pode ficar de fora sem alguém decidir.
    const { rows: tables } = await source.pool.query("select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname not in ('pg_catalog', 'information_schema', 'auth')");
    expect(tables.map((row) => row.name).filter((name) => !older.has(name)).sort()).toEqual(['backup.files', 'backup.runs', 'core.access_sessions', 'core.code_attempts', 'core.idempotency_keys']);

    // Depois da cópia, um tutor é apagado. O arquivo dele fica 30 dias na cópia e some.
    expect((await staff.call('POST', '/api/exams/customer/erase', { id: gone.customer, reason: 'Pedido do tutor' })).status).toBe(200);
    await runBackup(staff.services, store);
    expect((await store.keys('arquivos/')).length).toBe(3);
    await source.pool.query("update backup.files set gone_since = gone_since - interval '31 days'");
    await source.pool.query("update backup.runs set finished_at = finished_at - interval '31 hours'");
    expect((await health()).status).toBe(503);
    await runBackup(staff.services, store);
    expect((await store.keys('arquivos/')).length).toBe(2);
    expect((await health()).status).toBe(200);
    const newest = readCopy(stored.get(`banco/${day(0)}.json`) as string);

    // A recuperação da cópia antiga traz tudo de volta, menos quem foi apagado depois dela.
    const text = stored.get(`banco/${day(0)}.json`) as string;
    expect(() => readCopy(text.slice(0, text.lastIndexOf('\n')))).toThrow('incompleta');
    for (const { id, email } of older.get('auth.users')!) await target.pool.query('insert into auth.users values ($1, $2)', [id, email]);
    const db = await target.pool.connect();
    try {
      const restored = await restoreDatabase(db, older, newest);
      expect(restored.map((key) => `arquivos/${key}`).sort()).toEqual((await store.keys('arquivos/')).sort());
      await expect(restoreDatabase(db, older, newest)).rejects.toThrow('já tem dados');
    } finally { db.release(); }
    for (const [table, rows] of newest) {
      if (table === 'auth.users') continue;
      const { rows: [found] } = await target.pool.query(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as all from ${table} t`);
      const sorted = (list: object[]) => list.map((row) => JSON.stringify(row)).sort();
      expect([table, sorted(found.all)]).toEqual([table, sorted(rows)]);
    }
    const recovered = browser(clinic, clinic.org, files, target.pool);
    expect((await recovered.signIn()).status).toBe(200);
    expect((await recovered.call('GET', `/api/exams/files?id=${kept.report}`)).body).toContain(kept.customer);
  } finally {
    await source.drop();
    await target.drop();
  }
});

test('só o papel da cópia de segurança lê todas as empresas', async () => {
  for (const sql of ['select * from backup.dump()', 'select * from backup.runs', 'select * from backup.files_to_copy(1)', "select exams.delete_customer_data(gen_random_uuid(), gen_random_uuid())"]) {
    await expect(asApi(pool, null, (db) => db.query(sql)), sql).rejects.toMatchObject({ code: '42501' });
  }
  const db = await pool.connect();
  try {
    await db.query('set role fluy_backup');
    await expect(db.query('select 1 from core.customers')).rejects.toMatchObject({ code: '42501' });
  } finally {
    await db.query('reset role');
    db.release();
  }
});
