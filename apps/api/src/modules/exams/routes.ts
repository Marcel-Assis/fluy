import type { ExamSearch, KnownCustomer, Panel, PortalHome, TutorAccess } from '@fluy/contracts/api';
import { normalizeCpf } from '@fluy/contracts/document';
import { normalizePhone } from '@fluy/contracts/phone';
import { receiveFile, type FileStore, type Upload } from '../../core/files.ts';
import { readJson, Refusal } from '../../core/http.ts';
import type { Route } from '../../core/router.ts';
import { createCode, hashCode, portalRoute } from '../../core/portal.ts';
import { staffRoute } from '../../core/session.ts';

function phoneOf(value: unknown): string {
  const phone = typeof value === 'string' ? normalizePhone(value) : null;
  if (!phone) throw new Refusal(400, 'Confira o celular: DDD e 9 números.', 'invalid');
  return phone;
}

function cpfOf(value: unknown): string {
  const cpf = typeof value === 'string' ? normalizeCpf(value) : null;
  if (!cpf) throw new Refusal(400, 'Confira o CPF: um dos números não bate.', 'invalid');
  return cpf;
}

/** Exames visíveis para a pessoa. $2 é o usuário, para marcar os dela. */
export const examsSql = `
    select e.id, e.version::integer, e.unit_id as "unitId", u.name as unit, b.id as "petId", b.name as pet, c.id as "customerId", c.name as tutor, c.phone, e.rule_snapshot->>'type_name' as type, e.type_id as "typeId",
      case when e.professional_id is null then 'laboratory:' || e.laboratory_id else 'professional:' || e.professional_id end as "responsibleKey",
      coalesce(p.name, l.name) as responsible, coalesce(p.user_id = $2, false) as mine, e.stage, e.scheduled_on::text as "scheduledOn", e.performed_on::text as "performedOn",
      coalesce(bp.name, bl.name) as performer, e.due_on::text as "dueOn", r.id as "reportId", r.published_at as "publishedAt",
      (select coalesce(jsonb_agg(a.id order by a.position), '[]') from exams.attachments a
        where a.organization_id = r.organization_id and a.report_version_id = r.id) as "imageIds", e.notified_at as "notifiedAt",
      e.note, e.report_pending as "reportPending", r.object_key is not null as "hasReport", r.message,
      case when p.user_id = $2 and (e.stage in ('requested', 'processing') or e.report_pending) then (
        select m.display_name from (select a.user_id from core.audit_events a where a.organization_id = e.organization_id and a.entity_type = 'exam' and a.entity_id = e.id and a.action = 'assign'
          order by a.created_at desc limit 1) last join core.memberships m on m.organization_id = e.organization_id and m.user_id = last.user_id where last.user_id <> $2) end as "handedBy",
      exams.seen_at(e, r.published_at) as "seenAt"
    from exams.exams e
    join core.units u on u.organization_id = e.organization_id and u.id = e.unit_id
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    join core.customers c on c.organization_id = e.organization_id and c.id = e.customer_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    left join exams.professionals bp on bp.organization_id = e.organization_id and bp.id = e.performer_professional_id
    left join exams.laboratories bl on bl.organization_id = e.organization_id and bl.id = e.performer_laboratory_id
    left join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
    where e.organization_id = $1`;

const panelSql = `
with today as (select (now() at time zone timezone)::date as day from core.organizations where id = $1)
select (select day::text from today) as today, exams.holidays_from($1, (select day from today)) as holidays,
  (select coalesce(jsonb_agg(x order by x."dueOn" nulls last, x.pet), '[]') from (${examsSql} and (e.stage in ('requested', 'processing') or e.report_pending)) x) as exams,
  (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'category', t.category, 'also', t.also, 'businessDays', t.business_days, 'uses', (select count(*) from exams.exams e where e.organization_id = t.organization_id and e.type_id = t.id and e.created_at > now() - interval '180 days'),
    'images', exists (select 1 from exams.exams e join exams.report_versions r on r.organization_id = e.organization_id and r.exam_id = e.id and r.state = 'published'
      join exams.attachments a on a.organization_id = r.organization_id and a.report_version_id = r.id where e.organization_id = t.organization_id and e.type_id = t.id)) order by t.name), '[]') from exams.exam_types t where t.active) as types,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'mine', coalesce(user_id = $2, false)) order by name), '[]')
    from exams.professionals where active) as professionals,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from exams.laboratories where active) as laboratories`;

/** Validade do link do tutor, em dias. Proposta a confirmar com o fundador e a clínica. */
const linkDays = 90;
const searchLimit = 50;

async function fileResponse(files: FileStore, file?: Record<string, unknown>): Promise<Response> {
  const body = file ? await files.get(file.object_key as string) : null;
  if (!body) throw new Refusal(404, 'Arquivo não encontrado.');
  return new Response(body, { headers: { 'content-type': file!.media_type as string, 'content-disposition': 'attachment', 'cache-control': 'no-store' } });
}

const extensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const query = (request: Request, name: string) => new URL(request.url).searchParams.get(name);

export const examRoutes: readonly Route[] = [
  staffRoute('GET', '/api/exams', 'exams.view', async (db, _request, staff) => {
    const { rows } = await db.query(panelSql, [staff.organization, staff.user]);
    return rows[0] as unknown as Panel;
  }),
  staffRoute('POST', '/api/exams', 'exams.register', async (db, request) => {
    const { key, document, ...input } = await readJson(request);
    const cpf = document === undefined ? undefined : cpfOf(document);
    const { rows } = await db.query('select exams.register_exams($1, $2) as result', [key, { ...input, phone: phoneOf(input.phone) }]);
    // Na mesma transação: se o CPF não for aceito, nada é registrado.
    if (cpf) await db.query('select core.set_customer_document($1, $2)', [(rows[0]!.result as { customer_id: string }).customer_id, cpf]);
    return rows[0]!.result;
  }),
  // POST para o celular não ficar em endereço nem em registro de acesso.
  staffRoute('POST', '/api/exams/customers', 'exams.register', async (db, request) => {
    const { phone, document, unit_id: unit } = await readJson(request);
    // Pelo CPF, acha quem já tem cadastro e trocou de número.
    const { rows } = await db.query(`
      select c.id, c.name, c.phone, core.has_customer_document(c.id) as has_document, (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name), '[]')
        from core.beneficiaries b where b.organization_id = c.organization_id and b.customer_id = c.id) as pets
      from core.customers c where ${document === undefined ? 'c.phone = $1' : 'c.id in (select core.customers_by_document($1))'} and c.id in (select core.customers_in_unit($2)) order by c.created_at`, [document === undefined ? phoneOf(phone) : cpfOf(document), unit]);
    return rows as unknown as KnownCustomer[];
  }),
  staffRoute('POST', '/api/exams/change', 'exams.manage', async (db, request) => {
    const { id, version, command } = await readJson(request);
    const { rows } = await db.query('select exams.change_exam($1, $2, $3) as version', [id, version, command]);
    return { version: Number(rows[0]!.version) };
  }),
  staffRoute('GET', '/api/exams/history', 'exams.view', async (db, request) =>
    (await db.query('select exams.exam_history($1) as events', [query(request, 'id')])).rows[0]!.events),
  // Desfaz o último “Já foi feito”.
  staffRoute('POST', '/api/exams/undo', 'exams.manage', async (db, request) => {
    const { id, version } = await readJson(request);
    const { rows } = await db.query('select exams.undo_perform($1, $2) as version', [id, version]);
    return { version: Number(rows[0]!.version) };
  }),
  // POST para o nome e o celular não ficarem em endereço nem em registro de acesso.
  staffRoute('POST', '/api/exams/search', 'exams.view', async (db, request, staff) => {
    const { term } = await readJson(request);
    if (typeof term !== 'string' || term.trim().length < 2 || term.length > 100) throw new Refusal(400, 'Digite pelo menos 2 letras ou números.', 'invalid');
    const digits = /\p{L}/u.test(term) ? '' : term.replace(/\D/g, '');
    const { rows } = await db.query(`${examsSql}
      and (not exists (select 1 from unnest(string_to_array(core.name_key($3), ' ')) word
          where strpos(core.name_key(concat_ws(' ', b.name, c.name, e.rule_snapshot->>'type_name')), word) = 0)
        or (length($4) >= 3 and strpos(c.phone, $4) > 0))
      order by e.stage in ('published', 'cancelled'), coalesce(r.published_at, e.created_at) desc limit $5`, [staff.organization, staff.user, term, digits, searchLimit + 1]);
    return { exams: rows.slice(0, searchLimit) as unknown as ExamSearch['exams'], more: rows.length > searchLimit } satisfies ExamSearch;
  }),
  staffRoute('GET', '/api/exams/published', 'exams.view', async (db, _request, staff) => {
    const { rows } = await db.query(`${examsSql} and e.stage = 'published' order by r.published_at desc limit 100`, [staff.organization, staff.user]);
    return rows;
  }),
  // Um arquivo por pedido. O arquivo só fica registrado se o armazenamento confirmar, porque tudo está na mesma transação.
  staffRoute<Upload>('POST', '/api/exams/reports', 'exams.publish', async (db, request, _staff, { files }, { bytes, type, checksum }) => {
    const { rows } = await db.query('select * from exams.add_report($1, $2, $3)', [query(request, 'exam'), checksum, bytes.byteLength]);
    await files.put(rows[0]!.object_key as string, bytes, type);
    return { id: rows[0]!.id };
  }, (request, { scan }) => receiveFile(request, scan, 'report')),
  // Começa um resultado só com imagens, sem laudo.
  staffRoute('POST', '/api/exams/reports/images-only', 'exams.publish', async (db, request) => {
    const { exam } = await readJson(request);
    return { id: (await db.query('select id from exams.add_report($1, null, null)', [exam])).rows[0]!.id };
  }),
  staffRoute<Upload>('POST', '/api/exams/images', 'exams.publish', async (db, request, _staff, { files }, { bytes, type, checksum }) => {
    const { rows } = await db.query('select * from exams.add_image($1, $2, $3, $4)', [query(request, 'report'), type, checksum, bytes.byteLength]);
    await files.put(rows[0]!.object_key as string, bytes, type);
    return { id: rows[0]!.id };
  }, (request, { scan }) => receiveFile(request, scan, 'image')),
  staffRoute('GET', '/api/exams/files', 'exams.view', async (db, request, _staff, { files }) => {
    const { rows } = await db.query(`select object_key, 'application/pdf' as media_type from exams.report_versions where id = $1 and object_key is not null
      union all select object_key, media_type from exams.attachments where id = $1`, [query(request, 'id')]);
    return fileResponse(files, rows[0]);
  }),
  staffRoute('POST', '/api/exams/publish', 'exams.publish', async (db, request) => {
    const { id, version, report, reason, message, pending } = await readJson(request);
    if (typeof message === 'string' && message.trim().length > 500) throw new Refusal(400, 'O recado pode ter até 500 letras.', 'invalid');
    const { rows } = await db.query('select exams.publish_report($1, $2, $3, $4, $5, $6) as version', [id, version, report, reason ?? null, message ?? null, pending === true]);
    return { version: Number(rows[0]!.version) };
  }),
  staffRoute('POST', '/api/exams/withdraw', 'exams.publish', async (db, request) => {
    const { id, version, reason } = await readJson(request);
    const { rows } = await db.query('select exams.withdraw_report($1, $2, $3) as version', [id, version, reason]);
    return { version: Number(rows[0]!.version) };
  }),
  // Cada envio gera um link novo, porque o banco não guarda o código dos anteriores. Os antigos continuam valendo.
  staffRoute('POST', '/api/exams/link', 'core.links', async (db, request) => {
    const { id, renew } = await readJson(request);
    const { rows } = await db.query('select customer_id, exams.limited_staff() is null as sees_all from exams.exams where id = $1', [id]);
    if (!rows[0]) throw new Refusal(404, 'Exame não encontrado.');
    if (renew === true && !rows[0].sees_all) throw new Refusal(403, 'Você não tem acesso a isso.', 'denied');
    // O código fixo abre tudo o que é do tutor; quem só vê os próprios exames envia apenas o link.
    const entry = rows[0].sees_all ? (await db.query('select core.customer_code($1, $2) as code', [rows[0].customer_id, renew === true])).rows[0]!.code as string : null;
    const code = createCode();
    await db.query('select core.issue_access_link($1, $2, $3, exams.limited_staff())', [rows[0].customer_id, await hashCode(code), linkDays]);
    return { code, entry } satisfies TutorAccess;
  }),
  staffRoute('POST', '/api/exams/notified', 'core.links', async (db, request) => {
    await db.query('select exams.mark_notified($1)', [(await readJson(request)).id]);
    return { ok: true };
  }),
  // Trocar o celular cancela os links já enviados, inclusive para quem já abriu.
  staffRoute('POST', '/api/exams/phone', 'core.customers', async (db, request) => {
    const { id, phone } = await readJson(request);
    const { rows } = await db.query('select c.id, c.version from exams.exams e join core.customers c on c.organization_id = e.organization_id and c.id = e.customer_id where e.id = $1', [id]);
    if (!rows[0]) throw new Refusal(404, 'Exame não encontrado.');
    await db.query('select core.change_customer_phone($1, $2, $3)', [rows[0].id, rows[0].version, normalizePhone(String(phone))]);
    return { ok: true };
  }),
  staffRoute('POST', '/api/customers/phone', 'core.customers', async (db, request) => {
    const { id, phone } = await readJson(request);
    const { rows } = await db.query('select version from core.customers where id = $1', [id]);
    if (!rows[0]) throw new Refusal(404, 'Tutor não encontrado.');
    await db.query('select core.change_customer_phone($1, $2, $3)', [id, rows[0].version, phoneOf(phone)]);
    return { ok: true };
  }),
  // Corrige o CPF do tutor. Os acessos abertos com o anterior terminam.
  staffRoute('POST', '/api/customers/document', 'core.customers', async (db, request) => {
    const { id, document } = await readJson(request);
    const cpf = cpfOf(document);
    // As políticas do banco dizem se a pessoa vê este tutor.
    if (!(await db.query('select 1 from core.customers where id = $1', [id])).rows[0]) throw new Refusal(404, 'Tutor não encontrado.');
    await db.query('select core.set_customer_document($1, $2, true)', [id, cpf]);
    return { ok: true };
  }),
  // Para o tutor que esqueceu a senha: o próximo acesso volta a ser com o CPF. Ninguém da equipe vê ou escolhe a senha.
  staffRoute('POST', '/api/customers/password/reset', 'core.customers', async (db, request) => {
    const { id } = await readJson(request);
    if (!(await db.query('select 1 from core.customers where id = $1', [id])).rows[0]) throw new Refusal(404, 'Tutor não encontrado.');
    await db.query('select core.reset_customer_password($1)', [id]);
    return { ok: true };
  }),
  portalRoute('/api/portal/exams', async (db, session) => {
    const home = (await db.query('select exams.portal_exams($1) as home', [session])).rows[0]!.home as PortalHome;
    const changes = (await db.query('select exams.portal_changes($1) as changes', [session])).rows[0]!.changes as Record<string, object>;
    // Só os exames que portal_exams liberou recebem as mudanças.
    return { ...home, exams: home.exams.map((exam) => ({ ...exam, ...changes[exam.id] })) } satisfies PortalHome;
  }),
  // Lembrete para a agenda do próprio tutor. Outras pessoas podem ver a agenda, então não cita pet, exame nem clínica.
  portalRoute('/api/portal/reminder', async (db, session, request) => {
    const home = (await db.query('select exams.portal_exams($1) as home', [session])).rows[0]!.home as PortalHome;
    const day = query(request, 'date');
    if (!day || !home.exams.some((exam) => exam.due_on === day)) throw new Refusal(404, 'Lembrete não encontrado.');
    const compact = (date: string) => date.replaceAll('-', '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fluy//Exames//PT', 'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@fluy`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${compact(day)}`,
      'SUMMARY:Ver se o resultado saiu', `DESCRIPTION:Entre em ${new URL('/ver', request.url).href}`, `URL:${new URL('/ver', request.url).href}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Ver se o resultado saiu', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
    return new Response(`${lines.join('\r\n')}\r\n`, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="lembrete.ics"', 'cache-control': 'no-store' } });
  }),
  portalRoute('/api/portal/files', async (db, session, request, { files }) => {
    const id = query(request, 'id');
    const { rows } = await db.query('select * from exams.portal_file($1, $2)', [session, id]);
    const response = await fileResponse(files, rows[0]);
    const name = (await db.query('select exams.open_result($1, $2) as name', [session, id])).rows[0]!.name as string;
    // Abre direto no aparelho e, se for guardado, já tem nome. O PDF pode ser o próprio exame, e não um laudo.
    const encoded = encodeURIComponent(`${name.replace(/^Laudo/, 'Resultado')}.${extensions[rows[0]!.media_type as string] ?? 'bin'}`).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
    response.headers.set('content-disposition', `inline; filename*=UTF-8''${encoded}`);
    return response;
  }),
  staffRoute('GET', '/api/exams/settings', 'core.manage', async (db) => (await db.query('select exams.administration() as r')).rows[0]!.r),
  staffRoute('POST', '/api/exams/settings/types', 'core.manage', async (db, request) => {
    const { id, name, days, businessDays, active, category } = await readJson(request);
    return (await db.query('select exams.save_type($1, $2, $3, $4, $5, $6) as id', [id ?? null, name, days, businessDays === true, active !== false, category ?? null])).rows[0];
  }),
  staffRoute('POST', '/api/exams/settings/professionals', 'core.manage', async (db, request) => {
    const { id, name, userId, active } = await readJson(request);
    return (await db.query('select exams.save_professional($1, $2, $3, $4) as id', [id ?? null, name, userId ?? null, active !== false])).rows[0];
  }),
  staffRoute('POST', '/api/exams/settings/hand-over', 'core.manage', async (db, request) => {
    const { from, to } = await readJson(request);
    return { moved: (await db.query('select exams.hand_over($1, $2) as total', [from ?? null, to ?? null])).rows[0]!.total };
  }),
  staffRoute('POST', '/api/exams/settings/laboratories', 'core.manage', async (db, request) => {
    const { id, name, active } = await readJson(request);
    return (await db.query('select exams.save_laboratory($1, $2, $3) as id', [id ?? null, name, active !== false])).rows[0];
  }),
  staffRoute('POST', '/api/exams/settings/holidays', 'core.manage', async (db, request) => {
    const { day, description, remove, works } = await readJson(request);
    await db.query('select exams.save_holiday($1, $2, $3, $4)', [day, description ?? '', remove === true, works === true]);
    return { ok: true };
  }),
];
