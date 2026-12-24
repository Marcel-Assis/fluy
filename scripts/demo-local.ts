// Sobe o sistema neste computador com banco descartável, login de mentira e dados fictícios.
// Uso: npm run build && FLUY_TEST_DATABASE_URL=... npm run demo
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { handle } from '../apps/api/src/app.ts';
import type { Services } from '../apps/api/src/core/services.ts';
import { sendDailyNotices } from '../apps/api/src/modules/exams/daily.ts';
import { createClinic, createDatabase, fakeAuth, fakeFiles, register, stageReport } from '../supabase/tests/database.ts';

const port = Number(process.env.PORT ?? 8788);
const brand = process.env.BRAND?.toLowerCase() ?? null;
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const { pool, drop } = await createDatabase();
const clinic = await createClinic(pool);
await pool.query('update core.organizations set brand_color = $2 where id = $1', [clinic.org, brand]);
await pool.query("update core.memberships set display_name = 'Dra. Camila' where organization_id = $1", [clinic.org]);
await pool.query("update exams.professionals set name = 'Dra. Camila' where organization_id = $1", [clinic.org]);
await pool.query("update auth.users set email = 'camila@exemplo.test' where id = $1", [clinic.user]);
const north = randomUUID();
await pool.query("insert into core.units (organization_id, id, name) values ($1, $2, 'Unidade Norte')", [clinic.org, north]);
await pool.query('update core.memberships set all_units = true where organization_id = $1', [clinic.org]);
const colleague = randomUUID();
await pool.query("insert into exams.professionals (organization_id, id, name) values ($1, $2, 'Dr. Lucas')", [clinic.org, colleague]);
const samples = [['Thor', 'Maria Oliveira', '11955550101', -4], ['Pipoca', 'João Mendes', '11955550102', -1],
  ['Nina', 'Carlos Santos', '11955550103', 0], ['Bento', 'Paula Reis', '11955550104', 1], ['Amora', '', '11955550105', 6]] as const;
for (const [pet, tutor, phone, days] of samples) {
  const { exams } = await register(pool, clinic, { beneficiary_name: pet, customer_name: tutor, phone, unit_id: days > 0 ? north : clinic.unit });
  await pool.query(`update exams.exams set requested_on = requested_on - 10, performed_on = performed_on - 10,
    due_on = performed_on + $2::int, original_due_on = performed_on + $2::int where id = $1`, [exams[0]!.id, days]);
}
await register(pool, clinic, { beneficiary_name: 'Luna', phone: '11955550101', type_ids: [clinic.bloodTest], performed_on: null });
// Dia marcado que já passou: a lista pergunta se o exame foi feito.
await pool.query('update exams.exams set scheduled_on = requested_on - 1, requested_on = requested_on - 5 where organization_id = $1 and performed_on is null', [clinic.org]);
await pool.query("update core.units set contact_phone = '1155550100' where organization_id = $1", [clinic.org]);
await register(pool, clinic, { beneficiary_name: 'Fred', phone: '11955550106', professional_id: colleague });

// Uma clínica com movimento: a lista pronta de exames e um grupo longo.
await pool.query('select exams.add_common_types($1)', [clinic.org]);
for (const [index, pet] of ['Belinha', 'Chico', 'Duque', 'Frida', 'Gaia', 'Jade', 'Kiko', 'Lola'].entries()) {
  await register(pool, clinic, { beneficiary_name: pet, phone: `1195555${String(200 + index).padStart(4, '0')}`, type_ids: [clinic.bloodTest], ...(index % 2 && { professional_id: colleague }) });
}
const desk = randomUUID();
await pool.query('insert into auth.users values ($1, $2)', [desk, 'recepcao@equipe.fluy.invalid']);
await pool.query("insert into core.memberships (organization_id, user_id, display_name, all_units) values ($1, $2, 'Recepção', true)", [clinic.org, desk]);
await pool.query("insert into core.membership_permissions select $1, $2, p from unnest(array['exams.view', 'exams.view_all', 'exams.register', 'exams.manage', 'exams.publish', 'core.links', 'core.customers']) p", [clinic.org, desk]);

// Resultados enviados que ninguém abriu; um deles com retorno marcado para hoje.
for (const [index, [pet, tutor]] of ([['Mel', 'Ana Souza'], ['Toby', 'Rita Alves'], ['Simba', 'Pedro Lima']] as const).entries()) {
  const { exams: [exam] } = await register(pool, clinic, { beneficiary_name: pet, customer_name: tutor, phone: `1195555030${index}` });
  const report = await stageReport(pool, clinic, exam!.id);
  await pool.query("update exams.report_versions set state = 'published', published_at = now() - interval '4 days' where id = $1", [report.id]);
  await pool.query("update exams.exams set stage = 'published', notified_at = $2 where id = $1", [exam!.id, pet === 'Toby' ? new Date(Date.now() - 3 * 86_400_000) : null]);
  if (pet !== 'Mel') await pool.query(`insert into exams.contacts (organization_id, exam_id, kind, note, follow_up_on, created_by, created_at)
    values ($1, $2, $3, $4, $5, $6, now() - interval '3 days')`, [clinic.org, exam!.id, pet === 'Toby' ? 'notified' : 'no_answer', pet === 'Toby' ? null : 'Pediu para ligar depois das 14h', pet === 'Toby' ? null : new Date().toISOString().slice(0, 10), desk]);
}

await pool.query("insert into backup.runs (object_key, bytes) values ('banco/demonstracao.json', 1)");

await pool.query("insert into core.member_phones values ($1, $2, '11955550900')", [clinic.org, clinic.user]);

// Clínica recém-criada, para ver os primeiros passos.
const fresh = await createClinic(pool);
await pool.query("update core.organizations set name = 'Clínica Nova' where id = $1", [fresh.org]);
await pool.query("update core.memberships set display_name = 'Dra. Helena' where organization_id = $1", [fresh.org]);
await pool.query("update exams.professionals set name = 'Dra. Helena' where organization_id = $1", [fresh.org]);

const auth = fakeAuth({ 'nova@exemplo.test': { user: fresh.user, password: 'demonstracao' }, 'camila@exemplo.test': { user: clinic.user, password: 'demonstracao' }, 'recepcao@equipe.fluy.invalid': { user: desk, password: 'demonstracao' } }, pool);
// Aqui nenhum e-mail sai: o link de senha esquecida e o aviso diário aparecem no terminal.
const recover = auth.recover;
auth.recover = async (email) => { await recover(email); show('recovery', email); };
function show(kind: string, email: string) {
  const code = auth.mailbox.get(email);
  if (code) console.log(`E-mail para ${email}: http://localhost:${port}/senha#${kind}:${code}`);
}

const services: Services = {
  auth,
  files: fakeFiles(),
  // Só o formato é conferido aqui; antivírus não roda na demonstração.
  scan: async () => true,
  allowLogin: async () => true,
  async connect() {
    const client = await pool.connect();
    return { query: (sql, values) => client.query(sql, values), end: async () => client.release() };
  },
};
async function assets(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const file = /^\/assets\/[\w.-]+$/.test(pathname) ? pathname : '/index.html';
  try {
    return new Response(await readFile(new URL(`../apps/web/dist${file}`, import.meta.url)), { headers: { 'content-type': types[extname(file)] ?? 'application/octet-stream' } });
  } catch {
    return new Response('Rode npm run build antes.', { status: 404 });
  }
}

await sendDailyNotices(services, async ({ to, subject, text }) => console.log(`Aviso diário para ${to}\nAssunto: ${subject}\n${text}\n`), `http://localhost:${port}`);

const server = createServer(async (incoming, outgoing) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const request = new Request(`http://localhost:${port}${incoming.url}`, {
    method: incoming.method ?? 'GET', headers: Object.entries(incoming.headers).map(([name, value]) => [name, String(value)] as [string, string]),
    ...(chunks.length && { body: Buffer.concat(chunks) }),
  });
  const response = await handle(request, services, assets);
  for (const [name, value] of response.headers) if (name !== 'set-cookie') outgoing.setHeader(name, value);
  outgoing.setHeader('set-cookie', response.headers.getSetCookie());
  outgoing.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`Demonstração em http://localhost:${port}  camila@exemplo.test, recepcao ou nova@exemplo.test, senha demonstracao`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close(() => void drop().then(() => process.exit(0))).closeAllConnections());
