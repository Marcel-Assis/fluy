import type { KnownCustomer, Panel } from '@fluy/contracts/api';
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

/** Exames visíveis para a pessoa. $2 é o usuário, para marcar os dela. */
const examsSql = `
    select e.id, e.version::integer, e.unit_id as "unitId", u.name as unit, b.name as pet, c.name as tutor, c.phone, e.rule_snapshot->>'type_name' as type, e.type_id as "typeId",
      case when e.professional_id is null then 'laboratory:' || e.laboratory_id else 'professional:' || e.professional_id end as "responsibleKey",
      coalesce(p.name, l.name) as responsible, coalesce(p.user_id = $2, false) as mine, e.stage, e.scheduled_on::text as "scheduledOn", e.performed_on::text as "performedOn",
      coalesce(bp.name, bl.name) as performer, e.due_on::text as "dueOn", r.id as "reportId", r.published_at as "publishedAt",
      (select coalesce(jsonb_agg(a.id order by a.position), '[]') from exams.attachments a
        where a.organization_id = r.organization_id and a.report_version_id = r.id) as "imageIds", e.notified_at as "notifiedAt",
      (select min(v.created_at) from core.access_links k join core.access_events v on v.organization_id = k.organization_id and v.link_id = k.id
        where e.stage = 'published' and k.organization_id = e.organization_id and k.customer_id = e.customer_id and v.event = 'viewed' and v.created_at >= r.published_at
          and (k.only_staff is null or k.only_staff = e.created_by
            or e.professional_id in (select exams.professionals_of(e.organization_id, k.only_staff))
            or e.performer_professional_id in (select exams.professionals_of(e.organization_id, k.only_staff)))) as "seenAt"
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
select (select day::text from today) as today,
  (select coalesce(jsonb_agg(x order by x."dueOn" nulls last, x.pet), '[]') from (${examsSql} and e.stage <> 'cancelled' and (e.stage <> 'published' or e.notified_at is null)) x
    where x.stage <> 'published' or x."seenAt" is null) as exams,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from exams.exam_types where active) as types,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'mine', coalesce(user_id = $2, false)) order by name), '[]')
    from exams.professionals where active) as professionals,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from exams.laboratories where active) as laboratories`;

/** Validade do link do tutor, em dias. Proposta a confirmar com o fundador e a clínica. */
const linkDays = 90;

async function fileResponse(files: FileStore, file?: Record<string, unknown>): Promise<Response> {
  const body = file ? await files.get(file.object_key as string) : null;
  if (!body) throw new Refusal(404, 'Arquivo não encontrado.');
  return new Response(body, { headers: { 'content-type': file!.media_type as string, 'content-disposition': 'attachment', 'cache-control': 'no-store' } });
}

const query = (request: Request, name: string) => new URL(request.url).searchParams.get(name);

export const examRoutes: readonly Route[] = [
  staffRoute('GET', '/api/exams', 'exams.view', async (db, _request, staff) => {
    const { rows } = await db.query(panelSql, [staff.organization, staff.user]);
    return rows[0] as unknown as Panel;
  }),
  staffRoute('POST', '/api/exams', 'exams.register', async (db, request) => {
    const { key, ...input } = await readJson(request);
    const { rows } = await db.query('select exams.register_exams($1, $2) as result', [key, { ...input, phone: phoneOf(input.phone) }]);
    return rows[0]!.result;
  }),
  // POST para o celular não ficar em endereço nem em registro de acesso.
  staffRoute('POST', '/api/exams/customers', 'exams.register', async (db, request) => {
    const { phone, unit_id: unit } = await readJson(request);
    const { rows } = await db.query(`
      select c.id, c.name, (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name), '[]')
        from core.beneficiaries b where b.organization_id = c.organization_id and b.customer_id = c.id) as pets
      from core.customers c where c.phone = $1 and c.id in (select core.customers_in_unit($2)) order by c.created_at`, [phoneOf(phone), unit]);
    return rows as unknown as KnownCustomer[];
  }),
  staffRoute('POST', '/api/exams/change', 'exams.manage', async (db, request) => {
    const { id, version, command } = await readJson(request);
    const { rows } = await db.query('select exams.change_exam($1, $2, $3) as version', [id, version, command]);
    return { version: Number(rows[0]!.version) };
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
  staffRoute<Upload>('POST', '/api/exams/images', 'exams.publish', async (db, request, _staff, { files }, { bytes, type, checksum }) => {
    const { rows } = await db.query('select * from exams.add_image($1, $2, $3, $4)', [query(request, 'report'), type, checksum, bytes.byteLength]);
    await files.put(rows[0]!.object_key as string, bytes, type);
    return { id: rows[0]!.id };
  }, (request, { scan }) => receiveFile(request, scan, 'image')),
  staffRoute('GET', '/api/exams/files', 'exams.view', async (db, request, _staff, { files }) => {
    const { rows } = await db.query(`select object_key, 'application/pdf' as media_type from exams.report_versions where id = $1
      union all select object_key, media_type from exams.attachments where id = $1`, [query(request, 'id')]);
    return fileResponse(files, rows[0]);
  }),
  staffRoute('POST', '/api/exams/publish', 'exams.publish', async (db, request) => {
    const { id, version, report, reason } = await readJson(request);
    const { rows } = await db.query('select exams.publish_report($1, $2, $3, $4) as version', [id, version, report, reason ?? null]);
    return { version: Number(rows[0]!.version) };
  }),
  staffRoute('POST', '/api/exams/withdraw', 'exams.publish', async (db, request) => {
    const { id, version, reason } = await readJson(request);
    const { rows } = await db.query('select exams.withdraw_report($1, $2, $3) as version', [id, version, reason]);
    return { version: Number(rows[0]!.version) };
  }),
  // Cada envio gera um link novo, porque o banco não guarda o código dos anteriores. Os antigos continuam valendo.
  staffRoute('POST', '/api/exams/link', 'core.links', async (db, request) => {
    const { id } = await readJson(request);
    const { rows } = await db.query('select customer_id from exams.exams where id = $1', [id]);
    if (!rows[0]) throw new Refusal(404, 'Exame não encontrado.');
    const code = createCode();
    await db.query('select core.issue_access_link($1, $2, $3, exams.limited_staff())', [rows[0].customer_id, await hashCode(code), linkDays]);
    return { code };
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
  portalRoute('/api/portal/exams', async (db, session) => (await db.query('select exams.portal_exams($1) as home', [session])).rows[0]!.home),
  portalRoute('/api/portal/files', async (db, session, request, { files }) => {
    const { rows } = await db.query('select * from exams.portal_file($1, $2)', [session, query(request, 'id')]);
    return fileResponse(files, rows[0]);
  }),
  staffRoute('GET', '/api/exams/settings', 'core.manage', async (db) => (await db.query('select exams.administration() as r')).rows[0]!.r),
  staffRoute('POST', '/api/exams/settings/types', 'core.manage', async (db, request) => {
    const { id, name, days, businessDays, active } = await readJson(request);
    return (await db.query('select exams.save_type($1, $2, $3, $4, $5) as id', [id ?? null, name, days, businessDays === true, active !== false])).rows[0];
  }),
  staffRoute('POST', '/api/exams/settings/professionals', 'core.manage', async (db, request) => {
    const { id, name, userId, active } = await readJson(request);
    return (await db.query('select exams.save_professional($1, $2, $3, $4) as id', [id ?? null, name, userId ?? null, active !== false])).rows[0];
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
