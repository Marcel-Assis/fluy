import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { dueDate } from '../../packages/contracts/src/exams.ts';
import { allPermissions, asApi, createClinic, createDatabase, register, stageReport, type Clinic } from './database.ts';

let database: Awaited<ReturnType<typeof createDatabase>>;
let pool: pg.Pool;
beforeAll(async () => { database = await createDatabase(); pool = database.pool; });
afterAll(() => database?.drop());

const hash = (value: string) => createHash('sha256').update(value).digest();
const denied = { code: '42501' };

async function issueLink(clinic: Clinic, customer: string) {
  const token = randomBytes(32).toString('base64url');
  await asApi(pool, clinic, (db) => db.query('select core.issue_access_link($1, $2, 90, exams.limited_staff())', [customer, hash(token)]));
  return token;
}
async function enter(token: string) {
  const session = randomBytes(32).toString('base64url');
  const { rows } = await asApi(pool, null, (db) => db.query('select core.open_access_link($1, null, $2) as r', [hash(token), hash(session)]));
  return rows[0].r ? session : null;
}
async function portal(session: string) {
  const { rows } = await asApi(pool, null, (db) => db.query('select exams.portal_exams($1) as r', [hash(session)]));
  return rows[0].r.exams as { id: string; pet: string; unit: string; stage: string; report_id: string | null; image_ids: string[] }[];
}
const publish = (clinic: Clinic, exam: string, version: number, report: string, reason: string | null = null) =>
  asApi(pool, clinic, (db) => db.query('select exams.publish_report($1, $2, $3, $4)', [exam, version, report, reason]));
const change = (clinic: Clinic, exam: string, version: number, command: object) =>
  asApi(pool, clinic, (db) => db.query('select exams.change_exam($1, $2, $3)', [exam, version, command]));

test('todas as tabelas têm RLS forçada e uma empresa nunca vê a outra', async () => {
  const a = await createClinic(pool), b = await createClinic(pool);
  const created = await register(pool, b);
  await stageReport(pool, b, created.exams[0]!.id);
  await issueLink(b, created.customer_id);
  const { rows: tables } = await pool.query(`select n.nspname || '.' || c.relname as name, c.relrowsecurity and c.relforcerowsecurity as secured,
    has_table_privilege('fluy_api', c.oid, 'select') as readable,
    exists (select 1 from pg_attribute where attrelid = c.oid and attname = 'organization_id') as scoped
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('core', 'exams') and c.relkind = 'r'`);
  expect(tables.length).toBeGreaterThan(15);
  expect(tables.filter((t) => !t.secured)).toEqual([]);
  // Sem leitura completa pela API: códigos de link e sessões.
  expect(tables.filter((t) => !t.readable).map((t) => t.name).sort()).toEqual(['core.access_links', 'core.access_sessions', 'core.code_attempts', 'core.customer_codes', 'core.customer_documents', 'core.customer_passwords', 'core.member_phones', 'exams.daily_notices']);
  for (const { name, scoped } of tables.filter((t) => t.readable)) {
    const column = scoped ? 'organization_id' : 'id';
    const other = await asApi(pool, a, (db) => db.query(`select 1 from ${name} where ${column} = $1`, [b.org]));
    const none = await asApi(pool, null, (db) => db.query(`select 1 from ${name}`));
    expect([name, other.rowCount, none.rowCount]).toEqual([name, 0, 0]);
  }
  const links = await asApi(pool, a, (db) => db.query('select id from core.access_links'));
  expect(links.rowCount).toBe(0);
});

test('o papel de entrada da API não lê nada antes de assumir fluy_api', async () => {
  const clinic = await createClinic(pool);
  await register(pool, clinic);
  const db = await pool.connect();
  try {
    await db.query('set session authorization fluy_login');
    await expect(db.query('select 1 from exams.exams')).rejects.toMatchObject({ code: '42501' });
    await db.query('begin');
    await db.query('set local role fluy_api');
    expect((await db.query('select 1 from exams.exams')).rowCount).toBe(0);
    await db.query('select core.set_staff_context($1, $2)', [clinic.org, clinic.user]);
    expect((await db.query('select 1 from exams.exams')).rowCount).toBe(1);
    await db.query('commit');
    await expect(db.query('select 1 from exams.exams')).rejects.toMatchObject({ code: '42501' });
  } finally {
    db.release(true);
  }
});

test('operações com registros de outra empresa são recusadas', async () => {
  const a = await createClinic(pool), b = await createClinic(pool);
  const theirs = await register(pool, b);
  await expect(asApi(pool, { org: b.org, user: a.user }, async () => {})).rejects.toMatchObject(denied);
  await expect(register(pool, a, { professional_id: b.professional })).rejects.toMatchObject({ code: '22023' });
  await expect(register(pool, a, { unit_id: b.unit })).rejects.toMatchObject(denied);
  await expect(register(pool, a, { type_ids: [b.radiography] })).rejects.toMatchObject({ code: '22023' });
  await expect(register(pool, a, { customer_id: theirs.customer_id })).rejects.toMatchObject(denied);
  await expect(change(a, theirs.exams[0]!.id, 1, { kind: 'cancel', reason: 'teste' })).rejects.toMatchObject(denied);
  await expect(issueLink(a, theirs.customer_id)).rejects.toMatchObject(denied);
  await expect(asApi(pool, a, (db) => db.query('insert into core.customers (organization_id, phone) values ($1, $2)', [b.org, '11955550101'])))
    .rejects.toMatchObject(denied);
  // A chave composta barra a mistura mesmo para quem ignora RLS.
  await expect(pool.query("insert into core.beneficiaries (organization_id, customer_id, name) values ($1, $2, 'Thor')", [a.org, theirs.customer_id]))
    .rejects.toMatchObject({ code: '23503' });
});

test('permissões da recepção, pessoa desativada e módulo desligado', async () => {
  const desk = await createClinic(pool, ['exams.register']);
  const { exams: [exam] } = await register(pool, desk);
  const report = await stageReport(pool, desk, exam!.id);
  await expect(publish(desk, exam!.id, 1, report.id)).rejects.toMatchObject(denied);
  await expect(change(desk, exam!.id, 1, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' })).rejects.toMatchObject(denied);
  await pool.query('delete from core.organization_modules where organization_id = $1', [desk.org]);
  await expect(register(pool, desk, { beneficiary_name: 'Luna' })).rejects.toMatchObject(denied);
  await pool.query('update core.memberships set active = false where organization_id = $1', [desk.org]);
  await expect(asApi(pool, desk, async () => {})).rejects.toMatchObject(denied);
});

test('unidades da mesma clínica dividem tutores e pets, mas não os exames', async () => {
  const clinic = await createClinic(pool);
  const [north, colleague, manager] = [randomUUID(), randomUUID(), randomUUID()];
  await pool.query("insert into core.units (organization_id, id, name) values ($1, $2, 'Unidade Norte')", [clinic.org, north]);
  await pool.query('insert into auth.users values ($1), ($2)', [colleague, manager]);
  await pool.query(`insert into core.memberships (organization_id, user_id, display_name, all_units)
    values ($1, $2, 'Colega Exemplo', false), ($1, $3, 'Gerência Exemplo', true)`, [clinic.org, colleague, manager]);
  await pool.query('insert into core.membership_units values ($1, $2, $3)', [clinic.org, colleague, north]);
  await pool.query('insert into core.membership_permissions select $1, u, p from unnest($2::uuid[]) u, unnest($3::text[]) p', [clinic.org, [colleague, manager], allPermissions]);
  const inNorth = { ...clinic, user: colleague, unit: north };
  const inAll = { ...clinic, user: manager };

  const center = await register(pool, clinic);
  const norte = await register(pool, inNorth, { type_ids: [clinic.bloodTest] });
  expect([norte.customer_id, norte.beneficiary_id]).toEqual([center.customer_id, center.beneficiary_id]);
  await stageReport(pool, clinic, center.exams[0]!.id);
  const seen = async (staff: Clinic) => asApi(pool, staff, async (db) => [
    (await db.query('select id from exams.exams')).rows.map((row) => row.id).sort(),
    (await db.query('select id from exams.report_versions')).rowCount, (await db.query('select id from exams.attachments')).rowCount]);
  expect(await seen(clinic)).toEqual([[center.exams[0]!.id], 1, 1]);
  expect(await seen(inNorth)).toEqual([[norte.exams[0]!.id], 0, 0]);
  expect(await seen(inAll)).toEqual([[center.exams[0]!.id, norte.exams[0]!.id].sort(), 1, 1]);

  await expect(change(inNorth, center.exams[0]!.id, 1, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' })).rejects.toMatchObject(denied);
  await expect(register(pool, inNorth, { unit_id: clinic.unit, confirm_repeated: true })).rejects.toMatchObject(denied);
  await expect(register(pool, clinic, { unit_id: null })).rejects.toMatchObject({ code: '22023' });
  await change(inAll, center.exams[0]!.id, 1, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' });
  await pool.query('update core.units set active = false where id = $1', [north]);
  await expect(register(pool, inNorth, { beneficiary_name: 'Luna' })).rejects.toMatchObject(denied);
  expect(await seen(inNorth)).toEqual([[norte.exams[0]!.id], 0, 0]);
  // O tutor recebe um link só e vê os exames das duas unidades.
  const session = (await enter(await issueLink(clinic, center.customer_id)))!;
  expect((await portal(session)).map((exam) => exam.unit).sort()).toEqual(['Unidade Centro', 'Unidade Norte']);
});

test('clínica pode separar o cadastro por unidade e voltar atrás sem perder nada', async () => {
  const clinic = await createClinic(pool);
  const [north, colleague] = [randomUUID(), randomUUID()];
  await pool.query("insert into core.units (organization_id, id, name) values ($1, $2, 'Unidade Norte')", [clinic.org, north]);
  await pool.query('insert into auth.users values ($1)', [colleague]);
  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Colega Exemplo')", [clinic.org, colleague]);
  await pool.query('insert into core.membership_units values ($1, $2, $3)', [clinic.org, colleague, north]);
  await pool.query('insert into core.membership_permissions select $1, $2, p from unnest($3::text[]) p', [clinic.org, colleague, allPermissions]);
  const inNorth = { ...clinic, user: colleague, unit: north };
  const share = (on: boolean) => pool.query('update core.organizations set share_customers = $2 where id = $1', [clinic.org, on]);
  const count = async (staff: Clinic) => asApi(pool, staff, async (db) => [
    (await db.query('select id from core.customers')).rowCount, (await db.query('select id from core.beneficiaries')).rowCount]);

  const thor = await register(pool, clinic);
  expect(await count(inNorth)).toEqual([1, 1]);
  await share(false);
  expect(await count(inNorth)).toEqual([0, 0]);
  await expect(register(pool, inNorth, { customer_id: thor.customer_id })).rejects.toMatchObject(denied);
  const separate = await register(pool, inNorth);
  expect(separate.customer_id).not.toBe(thor.customer_id);
  expect(separate.beneficiary_id).not.toBe(thor.beneficiary_id);
  expect([await count(clinic), await count(inNorth)]).toEqual([[1, 1], [1, 1]]);
  // Quem está nas duas unidades continua usando o cadastro da unidade escolhida.
  await pool.query('update core.memberships set all_units = true where organization_id = $1 and user_id = $2', [clinic.org, clinic.user]);
  const again = await register(pool, { ...clinic, unit: north }, { type_ids: [clinic.bloodTest] });
  expect(again.customer_id).toBe(separate.customer_id);
  await share(true);
  expect(await count(inNorth)).toEqual([2, 2]);
  await expect(register(pool, inNorth, { beneficiary_name: 'Luna' })).rejects.toMatchObject({ code: 'FL001' });
});

test('celular reaproveita tutor e pet, e pede escolha quando há dúvida', async () => {
  const clinic = await createClinic(pool);
  const first = await register(pool, clinic, { customer_name: 'Maria Oliveira' });
  const same = await register(pool, clinic, { beneficiary_name: ' THÓR ', type_ids: [clinic.bloodTest] });
  expect([same.customer_id, same.beneficiary_id]).toEqual([first.customer_id, first.beneficiary_id]);
  const luna = await register(pool, clinic, { beneficiary_name: 'Luna' });
  expect(luna.customer_id).toBe(first.customer_id);
  expect(luna.beneficiary_id).not.toBe(first.beneficiary_id);
  await expect(register(pool, clinic, { customer_name: 'João Mendes', beneficiary_name: 'Pipoca' })).rejects.toMatchObject({ code: 'FL001' });
  const joao = await register(pool, clinic, { customer_name: 'João Mendes', beneficiary_name: 'Pipoca', new_customer: true });
  expect(joao.customer_id).not.toBe(first.customer_id);
  await expect(register(pool, clinic, { beneficiary_name: 'Nina' })).rejects.toMatchObject({ code: 'FL001' });
  await expect(register(pool, clinic, { phone: '1133334444' })).rejects.toMatchObject({ code: '22023' });
  await expect(register(pool, clinic, { customer_id: first.customer_id })).rejects.toMatchObject({ code: 'FL002' });
  await register(pool, clinic, { customer_id: first.customer_id, confirm_repeated: true });
});

test('dois registros simultâneos do mesmo celular criam um só tutor', async () => {
  const clinic = await createClinic(pool);
  const results = await Promise.all(['Thor', 'Luna', 'Nina', 'Thor'].map((beneficiary_name, i) =>
    register(pool, clinic, { beneficiary_name, type_ids: [i === 3 ? clinic.bloodTest : clinic.radiography] })));
  expect(new Set(results.map((r) => r.customer_id)).size).toBe(1);
  expect(new Set(results.map((r) => r.beneficiary_id)).size).toBe(3);
});

test('repetir o mesmo envio não duplica, inclusive em paralelo', async () => {
  const clinic = await createClinic(pool), key = randomUUID();
  const [a, b] = await Promise.all([register(pool, clinic, {}, key), register(pool, clinic, {}, key)]);
  expect(a).toEqual(b);
  const { rows } = await pool.query('select count(*)::int as n from exams.exams where organization_id = $1', [clinic.org]);
  expect(rows[0].n).toBe(1);
  await expect(register(pool, clinic, { beneficiary_name: 'Luna' }, key)).rejects.toMatchObject({ code: 'FL004' });
});

test('prazo no banco é igual ao do código compartilhado', async () => {
  const holidays = ['2026-12-25', '2027-01-01'];
  for (const start of ['2026-12-18', '2026-12-24', '2026-12-26', '2026-12-31']) for (const businessDays of [true, false]) for (const days of [0, 1, 5, 30]) {
    const { rows } = await pool.query('select exams.compute_due($1, $2, $3, $4)::text as d', [start, days, businessDays, JSON.stringify(holidays)]);
    expect(rows[0].d).toBe(dueDate(start, { days, businessDays, holidays }));
  }
});

test('prazo conta da data do exame, que pode ser anterior ao registro', async () => {
  const clinic = await createClinic(pool);
  const { rows: [d] } = await pool.query(`select (t - 5)::text as past, (t - 2)::text as due, (t + 1)::text as future, (t - 400)::text as old
    from (select (now() at time zone 'America/Sao_Paulo')::date as t) x`);
  const { exams: [exam] } = await register(pool, clinic, { performed_on: d.past, type_ids: [clinic.bloodTest] });
  expect(exam!.due_on).toBe(d.due);
  await expect(register(pool, clinic, { performed_on: d.past, type_ids: [clinic.bloodTest] })).rejects.toMatchObject({ code: 'FL002' });
  await register(pool, clinic, { type_ids: [clinic.bloodTest] });
  for (const performed_on of [d.future, d.old]) await expect(register(pool, clinic, { performed_on })).rejects.toMatchObject({ code: '22023' });
});

test('quem fez o exame pode ser diferente de quem envia o resultado', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const [lab, colleague] = [randomUUID(), randomUUID()];
  await pool.query("insert into exams.laboratories (organization_id, id, name) values ($1, $2, 'Laboratório Exemplo')", [clinic.org, lab]);
  await pool.query("insert into exams.professionals (organization_id, id, name) values ($1, $2, 'Dr. Exemplo')", [clinic.org, colleague]);
  const people = async (id: string) => (await pool.query('select professional_id, laboratory_id, performer_professional_id as by_professional, performer_laboratory_id as by_laboratory from exams.exams where id = $1', [id])).rows[0];
  const same = await register(pool, clinic);
  expect(await people(same.exams[0]!.id)).toMatchObject({ professional_id: clinic.professional, by_professional: clinic.professional });
  const outside = await register(pool, clinic, { type_ids: [clinic.bloodTest], performer_laboratory_id: lab });
  expect(await people(outside.exams[0]!.id)).toEqual({ professional_id: clinic.professional, laboratory_id: null, by_professional: null, by_laboratory: lab });
  await expect(register(pool, clinic, { beneficiary_name: 'Luna', performer_professional_id: other.professional })).rejects.toMatchObject({ code: '22023' });
  // Marcado como feito depois: vale quem marcou, mesmo que outra pessoa envie.
  const later = (await register(pool, clinic, { beneficiary_name: 'Nina', performed_on: null, professional_id: colleague })).exams[0]!.id;
  expect(await people(later)).toMatchObject({ by_professional: null, by_laboratory: null });
  const { rows: [{ today }] } = await pool.query("select (now() at time zone 'America/Sao_Paulo')::date::text as today");
  await change(clinic, later, 1, { kind: 'perform', date: today });
  expect(await people(later)).toMatchObject({ professional_id: colleague, by_professional: clinic.professional });
});

test('regra do profissional vale no lugar da regra do tipo', async () => {
  const clinic = await createClinic(pool);
  await pool.query('insert into exams.exam_rules (organization_id, type_id, professional_id, days) values ($1, $2, $3, 10)', [clinic.org, clinic.radiography, clinic.professional]);
  const { exams: [exam] } = await register(pool, clinic);
  const { rows } = await pool.query('select due_on - performed_on as days from exams.exams where id = $1', [exam!.id]);
  expect(rows[0].days).toBe(10);
});

test('médico vê só os próprios exames; quem tem acesso a todos vê os dos colegas', async () => {
  const clinic = await createClinic(pool);
  const team = async (name: string, permissions: string[], doctor: boolean) => {
    const user = randomUUID(), professional = randomUUID();
    await pool.query('insert into auth.users values ($1)', [user]);
    await pool.query('insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, $3)', [clinic.org, user, name]);
    await pool.query('insert into core.membership_units values ($1, $2, $3)', [clinic.org, user, clinic.unit]);
    await pool.query('insert into core.membership_permissions select $1, $2, p from unnest($3::text[]) p', [clinic.org, user, permissions]);
    if (doctor) await pool.query('insert into exams.professionals (organization_id, id, name, user_id) values ($1, $2, $3, $4)', [clinic.org, professional, name, user]);
    return { ...clinic, user, professional };
  };
  const limited = allPermissions.filter((permission) => !['exams.view_all', 'core.manage', 'core.customers'].includes(permission));
  const ana = await team('Dra. Ana', limited, true), bruno = await team('Dr. Bruno', limited, true);
  const desk = await team('Recepção', [...limited, 'exams.view_all'], false);
  const { customer_id: tutor, exams: [ofAna] } = await register(pool, ana);
  const { exams: [ofBruno] } = await register(pool, desk, { type_ids: [clinic.bloodTest], professional_id: bruno.professional });
  // Bruno fez o exame, mas quem envia é a Ana: os dois veem.
  const { exams: [shared] } = await register(pool, desk, { beneficiary_name: 'Luna', professional_id: ana.professional, performer_professional_id: bruno.professional });
  const visible = async (staff: Clinic, table = 'exams') => (await asApi(pool, staff, (db) => db.query(`select id from exams.${table}`))).rows.map((row) => row.id).sort();
  const report = await stageReport(pool, ana, ofAna!.id);
  await publish(ana, ofAna!.id, 1, report.id);

  expect(await visible(ana)).toEqual([ofAna!.id, shared!.id].sort());
  expect(await visible(bruno)).toEqual([ofBruno!.id, shared!.id].sort());
  expect(await visible(desk)).toEqual([ofAna!.id, ofBruno!.id, shared!.id].sort());
  expect([await visible(bruno, 'report_versions'), await visible(bruno, 'attachments')]).toEqual([[], []]);
  expect(await visible(desk, 'report_versions')).toEqual([report.id]);
  await expect(change(bruno, ofAna!.id, 2, { kind: 'cancel', reason: 'Teste' })).rejects.toMatchObject(denied);
  await expect(asApi(pool, bruno, (db) => db.query("select exams.withdraw_report($1, 2, 'Teste')", [ofAna!.id]))).rejects.toMatchObject(denied);
  await expect(asApi(pool, bruno, (db) => db.query('select * from exams.add_report($1, $2, 10)', [ofAna!.id, hash('x')]))).rejects.toMatchObject(denied);
  // Avisa da repetição sem mostrar o exame do colega.
  await expect(register(pool, bruno)).rejects.toMatchObject({ code: 'FL002' });

  // O link do Bruno não pode servir para ele abrir o laudo da Ana.
  const fromBruno = (await enter(await issueLink(bruno, tutor)))!, fromDesk = (await enter(await issueLink(desk, tutor)))!;
  expect((await portal(fromBruno)).map((exam) => exam.id).sort()).toEqual([ofBruno!.id, shared!.id].sort());
  expect(await portal(fromDesk)).toHaveLength(3);
  const file = async (session: string) => (await asApi(pool, null, (db) => db.query('select * from exams.portal_file($1, $2)', [hash(session), report.id]))).rowCount;
  expect([await file(fromBruno), await file(fromDesk)]).toEqual([0, 1]);
  // No mesmo aparelho, um link que mostra mais troca a sessão; um que mostra menos mantém a que já existe.
  const reopen = async (staff: Clinic, session: string) => {
    const token = await issueLink(staff, tutor);
    return (await asApi(pool, null, (db) => db.query('select core.open_access_link($1, $2, $3) as r', [hash(token), hash(session), randomBytes(32)]))).rows[0].r.reused;
  };
  expect([await reopen(desk, fromBruno), await reopen(bruno, fromDesk), await reopen(ana, fromBruno)]).toEqual([false, true, false]);
});

test('etapas, remarcação, cancelamento com motivo e proteção contra edição simultânea', async () => {
  const clinic = await createClinic(pool);
  const { exams: [exam] } = await register(pool, clinic, { performed_on: null });
  const id = exam!.id;
  const { rows: [{ today }] } = await pool.query("select (now() at time zone 'America/Sao_Paulo')::date::text as today");
  await expect(change(clinic, id, 1, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' })).rejects.toMatchObject({ code: '22023' });
  await change(clinic, id, 1, { kind: 'perform', date: today });
  await expect(change(clinic, id, 2, { kind: 'cancel' })).rejects.toMatchObject({ code: '22023' });
  await expect(change(clinic, id, 2, { kind: 'reschedule', date: '2026-12-01' })).rejects.toMatchObject({ code: '22023' });
  const race = await Promise.allSettled([1, 2].map(() => change(clinic, id, 2, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' })));
  expect(race.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(race.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'FL003' } });
  const { rows } = await pool.query('select stage, due_on::text, original_due_on < due_on as kept from exams.exams where id = $1', [id]);
  expect(rows[0]).toEqual({ stage: 'processing', due_on: '2030-01-10', kept: true });
  await change(clinic, id, 3, { kind: 'cancel', reason: 'Desistência' });
  await expect(change(clinic, id, 4, { kind: 'reschedule', date: '2030-01-10', reason: 'Equipamento parado' })).rejects.toMatchObject({ code: '22023' });
});

test('tutor acompanha pelo link e só vê arquivos publicados, dos próprios pets', async () => {
  const clinic = await createClinic(pool);
  const mine = await register(pool, clinic);
  await register(pool, clinic, { phone: '11955550202', beneficiary_name: 'Pipoca' });
  const exam = mine.exams[0]!.id;
  const token = await issueLink(clinic, mine.customer_id);
  const session = (await enter(token))!;
  const unchecked = await stageReport(pool, clinic, exam, 1, false);
  await expect(publish(clinic, exam, 1, unchecked.id)).rejects.toMatchObject({ code: '22023' });
  expect(await portal(session)).toMatchObject([{ id: exam, pet: 'Thor', stage: 'processing', report_id: null, image_ids: [] }]);

  const first = await stageReport(pool, clinic, exam, 2);
  await publish(clinic, exam, 1, first.id);
  expect(await portal(session)).toMatchObject([{ stage: 'published', report_id: first.id, image_ids: [first.image] }]);
  const second = await stageReport(pool, clinic, exam, 3);
  await expect(publish(clinic, exam, 2, second.id)).rejects.toMatchObject({ code: '22023' });
  await publish(clinic, exam, 2, second.id, 'Laudo corrigido');
  expect(await portal(session)).toMatchObject([{ report_id: second.id, image_ids: [second.image] }]);
  await asApi(pool, clinic, (db) => db.query("select exams.withdraw_report($1, 3, 'Laudo de outro pet')", [exam]));
  expect(await portal(session)).toMatchObject([{ stage: 'processing', report_id: null, image_ids: [] }]);
});

test('trocar o celular, cancelar ou vencer o link encerra também quem já entrou', async () => {
  const clinic = await createClinic(pool);
  const { customer_id: customer } = await register(pool, clinic);
  const newSession = async () => (await enter(await issueLink(clinic, customer)))!;
  const steps = [
    () => asApi(pool, clinic, (db) => db.query("select core.change_customer_phone($1, 1, '11955550303')", [customer])),
    () => asApi(pool, clinic, (db) => db.query('select core.revoke_access_links($1)', [customer])),
    () => pool.query("update core.access_links set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where customer_id = $1", [customer]),
  ];
  for (const step of steps) {
    const session = await newSession();
    expect(await portal(session)).toHaveLength(1);
    await step();
    await expect(portal(session)).rejects.toMatchObject(denied);
  }
});

test('a API não lê códigos, não apaga histórico e não chama função interna', async () => {
  const clinic = await createClinic(pool);
  await register(pool, clinic);
  for (const sql of ['select token_hash from core.access_links', 'select * from core.access_sessions', 'delete from core.audit_events',
    "update core.audit_events set action = 'x'", "select * from core.session_customer('\\x00')", 'update core.membership_permissions set permission = permission']) {
    await expect(asApi(pool, clinic, (db) => db.query(sql)), sql).rejects.toMatchObject(denied);
  }
});

test('ninguém além da API tem acesso', async () => {
  const { rows } = await pool.query(`select p.oid::regprocedure::text as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('core', 'exams', 'backup') and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)`);
  expect(rows).toEqual([]);
});

test('feriados nacionais entram sozinhos, e a clínica pode trabalhar neles', async () => {
  const clinic = await createClinic(pool);
  const days = async (from: string) => (await pool.query('select exams.holidays_from($1, $2) as d', [clinic.org, from])).rows[0].d as string[];
  // Páscoa: 05/04/2026, 28/03/2027 e 16/04/2028.
  expect(await days('2026-01-01')).toEqual(expect.arrayContaining(['2026-04-03', '2026-11-20', '2026-12-25', '2027-03-26', '2028-04-14']));
  const save = (day: string, remove: boolean, works: boolean) => asApi(pool, clinic, (db) => db.query('select exams.save_holiday($1, $2, $3, $4)', [day, 'Teste', remove, works]));
  await save('2026-12-25', false, true);
  await save('2026-12-28', false, false);
  expect((await days('2026-12-20')).slice(0, 2)).toEqual(['2026-12-28', '2027-01-01']);
  await save('2026-12-25', true, false);
  expect((await days('2026-12-20'))[0]).toBe('2026-12-25');
  await expect(save('2026-12-24', false, true)).rejects.toMatchObject({ code: '22023' });
});

test('corrigir conserta pet, tipo e data, recalcula o prazo e guarda o que era antes', async () => {
  const clinic = await createClinic(pool), other = await createClinic(pool);
  const { rows: [{ today, before }] } = await pool.query("select t::text as today, (t - 5)::text as before from (select (now() at time zone 'America/Sao_Paulo')::date as t) x");
  const first = await register(pool, clinic, { beneficiary_name: 'Thro' });
  const id = first.exams[0]!.id;
  const state = async () => (await pool.query(`select b.id as pet_id, b.name as pet, e.rule_snapshot->>'type_name' as type, e.performed_on::text, e.due_on - e.performed_on as days
    from exams.exams e join core.beneficiaries b on b.id = e.beneficiary_id where e.id = $1`, [id])).rows[0];
  await expect(change(clinic, id, 1, { kind: 'correct', pet: 'Thor' })).rejects.toMatchObject({ code: '22023' });
  // Único exame do pet: o nome é consertado, sem criar outro.
  await change(clinic, id, 1, { kind: 'correct', pet: 'Thor', type_id: clinic.bloodTest, date: before, reason: 'Digitação' });
  expect(await state()).toEqual({ pet_id: first.beneficiary_id, pet: 'Thor', type: 'Hemograma', performed_on: before, days: 3 });
  const luna = await register(pool, clinic, { beneficiary_name: 'Luna' });
  await change(clinic, id, 2, { kind: 'correct', pet: 'luna', reason: 'Pet trocado' });
  expect((await state()).pet_id).toBe(luna.beneficiary_id);
  // Luna já tem outro exame: um nome diferente vira outro pet, e o exame dela não muda.
  await change(clinic, id, 3, { kind: 'correct', pet: 'Nina', reason: 'Pet trocado' });
  expect((await state()).pet).toBe('Nina');
  expect((await pool.query('select name from core.beneficiaries where id = $1', [luna.beneficiary_id])).rows[0].name).toBe('Luna');
  await expect(change(clinic, id, 4, { kind: 'correct', type_id: other.radiography, reason: 'x' })).rejects.toMatchObject({ code: '22023' });
  const { rows } = await pool.query("select reason, metadata->'before'->>'performed_on' as was from core.audit_events where entity_id = $1 and action = 'correct' order by created_at limit 1", [id]);
  expect(rows[0]).toEqual({ reason: 'Digitação', was: today });
});

test('médico passa o exame adiante e deixa de vê-lo se não registrou nem fez', async () => {
  const clinic = await createClinic(pool);
  const team = async (name: string) => {
    const user = randomUUID(), professional = randomUUID();
    await pool.query('insert into auth.users values ($1, $2)', [user, `${user}@exemplo.test`]);
    await pool.query('insert into core.memberships (organization_id, user_id, display_name, all_units) values ($1, $2, $3, true)', [clinic.org, user, name]);
    for (const permission of ['exams.view', 'exams.manage']) await pool.query('insert into core.membership_permissions values ($1, $2, $3)', [clinic.org, user, permission]);
    await pool.query('insert into exams.professionals (organization_id, id, name, user_id) values ($1, $2, $3, $4)', [clinic.org, professional, name, user]);
    return { ...clinic, user, professional };
  };
  const ana = await team('Dra. Ana'), bruno = await team('Dr. Bruno');
  const id = (await register(pool, clinic, { professional_id: ana.professional, performed_on: null })).exams[0]!.id;
  const sees = async (who: Clinic) => (await asApi(pool, who, (db) => db.query('select 1 from exams.exams where id = $1', [id]))).rowCount;
  await expect(change(bruno, id, 1, { kind: 'assign', professional_id: bruno.professional })).rejects.toMatchObject(denied);
  await change(ana, id, 1, { kind: 'assign', professional_id: bruno.professional });
  expect([await sees(ana), await sees(bruno)]).toEqual([0, 1]);
  await expect(change(ana, id, 2, { kind: 'cancel', reason: 'x' })).rejects.toMatchObject(denied);
});
