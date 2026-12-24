import { randomBytes, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import type { AuthClient } from '../../apps/api/src/core/auth.ts';
import type { FileStore } from '../../apps/api/src/core/files.ts';

const adminUrl = process.env.FLUY_TEST_DATABASE_URL;
const root = new URL('../', import.meta.url);

/** Cria um banco descartável com as migrações do repositório. Nunca aceita um servidor remoto. */
export async function createDatabase() {
  if (!adminUrl) throw new Error('Defina FLUY_TEST_DATABASE_URL com um Postgres local de testes.');
  const url = new URL(adminUrl);
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Os testes de banco só rodam em um Postgres local.');
  const name = `fluy_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${name} template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'`);
  url.pathname = `/${name}`;
  // Papéis valem para o servidor inteiro: dois arquivos de teste não podem criá-los ao mesmo tempo.
  await admin.query('select pg_advisory_lock(715)');
  const pool = new pg.Pool({ connectionString: url.href });
  const setup = await pool.connect();
  await setup.query(await readFile(new URL('tests/bootstrap.sql', root), 'utf8'));
  await setup.query(`grant create on database ${name} to fluy_owner`);
  await setup.query('set role fluy_owner');
  for (const file of (await readdir(new URL('migrations/', root))).sort()) {
    await setup.query('begin');
    await setup.query(await readFile(new URL(`migrations/${file}`, root), 'utf8'));
    await setup.query('commit');
  }
  setup.release(true);
  await admin.query('select pg_advisory_unlock(715)');
  return {
    pool,
    async drop() {
      await pool.end();
      await admin.query(`drop database ${name}`);
      await admin.end();
    },
  };
}

export interface Staff { org: string; user: string }

/** Executa como a API: papel fluy_api em uma transação, com ou sem contexto de equipe. */
export async function asApi<T>(pool: pg.Pool, staff: Staff | null, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    await db.query('set local role fluy_api');
    if (staff) await db.query('select core.set_staff_context($1, $2)', [staff.org, staff.user]);
    const result = await work(db);
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback');
    throw error;
  } finally {
    db.release();
  }
}

export const allPermissions = ['exams.view', 'exams.view_all', 'core.customers', 'core.links', 'exams.register', 'exams.manage', 'exams.publish', 'core.manage'];

/** Empresa fictícia com uma pessoa na equipe, uma unidade, um profissional e dois tipos de exame. */
export async function createClinic(pool: pg.Pool, permissions = allPermissions) {
  const org = randomUUID(), user = randomUUID(), professional = randomUUID(), unit = randomUUID(), radiography = randomUUID(), bloodTest = randomUUID();
  await pool.query('insert into auth.users values ($1, $2)', [user, `${user}@exemplo.test`]);
  await pool.query("insert into core.organizations (id, name) values ($1, 'Clínica Exemplo')", [org]);
  await pool.query("insert into core.organization_modules (organization_id, module) values ($1, 'exams')", [org]);
  await pool.query("insert into core.units (organization_id, id, name) values ($1, $2, 'Unidade Centro')", [org, unit]);
  await pool.query("insert into core.memberships (organization_id, user_id, display_name) values ($1, $2, 'Pessoa Exemplo')", [org, user]);
  await pool.query('insert into core.membership_units values ($1, $2, $3)', [org, user, unit]);
  for (const permission of permissions) await pool.query('insert into core.membership_permissions values ($1, $2, $3)', [org, user, permission]);
  await pool.query("insert into exams.professionals (organization_id, id, name, user_id) values ($1, $2, 'Dra. Exemplo', $3)", [org, professional, user]);
  // Os testes usam dois tipos conhecidos, e não a lista que já vem pronta.
  await pool.query('delete from exams.exam_types where organization_id = $1', [org]);
  await pool.query("insert into exams.exam_types (organization_id, id, name, days) values ($1, $2, 'Radiografia', 1), ($1, $3, 'Hemograma', 3)", [org, radiography, bloodTest]);
  return { org, user, unit, professional, radiography, bloodTest };
}
export type Clinic = Awaited<ReturnType<typeof createClinic>>;

export async function register(pool: pg.Pool, clinic: Clinic, input: object = {}, key: string = randomUUID()) {
  const payload = { unit_id: clinic.unit, phone: '11955550101', beneficiary_name: 'Thor', type_ids: [clinic.radiography], professional_id: clinic.professional, ...input };
  const { rows } = await asApi(pool, clinic, (db) => db.query('select exams.register_exams($1, $2) as r', [key, payload]));
  return rows[0].r as { customer_id: string; beneficiary_id: string; exams: { id: string; due_on: string | null; version: number }[] };
}

/** Laudo com uma imagem, já verificados. O envio real de arquivos é da etapa 4. */
export async function stageReport(pool: pg.Pool, clinic: Clinic, exam: string, number = 1, imageVerified = true) {
  const id = randomUUID(), image = randomUUID();
  await pool.query(`insert into exams.report_versions (organization_id, id, exam_id, number, object_key, checksum, bytes, verified_at, created_by)
    values ($1, $2, $3, $4, $5, $6, 10, now(), $7)`, [clinic.org, id, exam, number, randomUUID(), randomBytes(32), clinic.user]);
  await pool.query(`insert into exams.attachments (organization_id, id, report_version_id, position, object_key, media_type, checksum, bytes, verified_at)
    values ($1, $2, $3, 1, $4, 'image/png', $5, 10, $6)`, [clinic.org, image, id, randomUUID(), randomBytes(32), imageVerified ? new Date() : null]);
  return { id, image };
}

/** Login de mentira. Os códigos de acesso vencem quando o teste manda, e os e-mails ficam em `mailbox`. */
export function fakeAuth(people: Record<string, { user: string; password: string; temporary?: boolean }>, pool?: pg.Pool): AuthClient & { expire(): void; mailbox: Map<string, string> } {
  const access = new Map<string, string>(), refresh = new Map<string, string>(), mailbox = new Map<string, string>();
  const issue = (user: string) => {
    const tokens = { access: randomUUID(), refresh: randomUUID() };
    access.set(tokens.access, user);
    refresh.set(tokens.refresh, user);
    return tokens;
  };
  return {
    async signIn(email, password) {
      const person = people[email];
      if (!person || person.password !== password) return null;
      await pool?.query('update auth.users set last_sign_in_at = now() where id = $1', [person.user]);
      return issue(person.user);
    },
    async refresh(token) { const user = refresh.get(token); refresh.delete(token); return user ? issue(user) : null; },
    async user(token) {
      const id = access.get(token);
      const [email, person] = Object.entries(people).find(([, { user }]) => user === id) ?? [];
      return email && person ? { id: person.user, email, temporary: !!person.temporary } : null;
    },
    async signOut(token) { access.delete(token); },
    async create(email, password) {
      if (people[email]) return null;
      const user = randomUUID();
      await pool!.query('insert into auth.users values ($1, $2)', [user, email]);
      people[email] = { user, password, temporary: true };
      return user;
    },
    async update(user, change) {
      const found = Object.entries(people).find(([, person]) => person.user === user);
      if (!found) return false;
      const [email, person] = found;
      if (change.password) {
        person.password = change.password;
        for (const tokens of [access, refresh]) for (const [token, owner] of tokens) if (owner === user) tokens.delete(token);
      }
      if (change.temporary !== undefined) person.temporary = change.temporary;
      if (change.email && change.email !== email) {
        delete people[email];
        people[change.email] = person;
        await pool!.query('update auth.users set email = $2 where id = $1', [user, change.email]);
      }
      return true;
    },
    async discard(user) {
      for (const [email, person] of Object.entries(people)) if (person.user === user) delete people[email];
      await pool!.query('delete from auth.users where id = $1', [user]);
    },
    async retire(user) { return this.update(user, { email: `saiu-${user}@equipe.fluy.invalid`, password: randomUUID() }); },
    async recover(email) { if (people[email]) mailbox.set(email, randomUUID()); },
    async setPassword(code, password) {
      const email = [...mailbox].find(([, sent]) => sent === code)?.[0];
      if (!email) return null;
      mailbox.delete(email);
      Object.assign(people[email]!, { password, temporary: false });
      return issue(people[email]!.user);
    },
    expire: () => access.clear(),
    mailbox,
  };
}

/** Armazenamento em memória. */
export function fakeFiles(): FileStore & { stored: Map<string, Uint8Array<ArrayBuffer>> } {
  const stored = new Map<string, Uint8Array<ArrayBuffer>>();
  return {
    stored,
    async put(key, bytes) { stored.set(key, bytes); },
    async get(key) { return stored.get(key) ?? null; },
    async remove(keys) { for (const key of keys) stored.delete(key); },
  };
}
