import type { CustomerData, CustomerFile, Reception } from '@fluy/contracts/api';
import { readJson, Refusal } from '../../core/http.ts';
import type { Route } from '../../core/router.ts';
import { staffRoute } from '../../core/session.ts';
import { examsSql } from './routes.ts';

const fileLimit = 100;

const todaySql = '(select (now() at time zone timezone)::date from core.organizations where id = $1)';
const contactSql = `jsonb_build_object('id', k.id, 'examId', k.exam_id, 'kind', k.kind, 'note', k.note, 'followUpOn', k.follow_up_on, 'by', m.display_name, 'at', k.created_at)`;

/** Só o que a recepção pode precisar resolver: atrasados e quem espera um retorno. */
const receptionSql = `
with last as materialized (
  select distinct on (e.customer_id) e.customer_id, k.exam_id, k.follow_up_on, ${contactSql} as contact
  from exams.contacts k join exams.exams e on e.organization_id = k.organization_id and e.id = k.exam_id
  join core.memberships m on m.organization_id = k.organization_id and m.user_id = k.created_by
  where k.organization_id = $1 and k.kind <> 'chased' order by e.customer_id, k.created_at desc, k.id
), chases as materialized (
  select distinct on (k.exam_id) k.exam_id, ${contactSql} as contact
  from exams.contacts k join core.memberships m on m.organization_id = k.organization_id and m.user_id = k.created_by
  where k.organization_id = $1 and k.kind = 'chased' order by k.exam_id, k.created_at desc, k.id
), listed as (${examsSql} and (((e.stage = 'processing' or e.report_pending) and e.due_on < ${todaySql})
  or exists (select 1 from last w where w.customer_id = e.customer_id and w.follow_up_on is not null and (e.stage <> 'cancelled' or e.id = w.exam_id))))
select ${todaySql}::text as today, exams.chase_phones() as phones, (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('lastContact', l.contact, 'lastChase', h.contact) order by x."dueOn" nulls last, x.pet), '[]')
  from listed x left join last l on l.customer_id = x."customerId" left join chases h on h.exam_id = x.id) as exams`;

export const receptionRoutes: readonly Route[] = [
  staffRoute('GET', '/api/exams/reception', 'exams.view_all', async (db, _request, staff) => {
    const { rows } = await db.query(receptionSql, [staff.organization, staff.user]);
    const { today, exams, phones } = rows[0] as unknown as Reception;
    // Só os números de quem está nesta lista.
    const owing = exams.flatMap(({ responsibleKey: key }): [string, string][] => { const phone = phones[key.replace('professional:', '')]; return phone ? [[key, phone]] : []; });
    return { today, exams, phones: Object.fromEntries(owing) } satisfies Reception;
  }),
  // Quem só vê os próprios exames recebe a ficha só com eles.
  staffRoute('POST', '/api/exams/customer', 'exams.view', async (db, request, staff) => {
    const { id } = await readJson(request);
    const { rows: exams } = await db.query(`${examsSql} and e.customer_id = $3 order by e.stage = 'cancelled', e.requested_on desc, e.created_at desc limit ${fileLimit}`, [staff.organization, staff.user, id]);
    const { rows: [customer] } = await db.query(`select c.id, c.version::integer, c.name, c.phone, core.has_customer_document(c.id) as "hasDocument", core.has_customer_password(c.id) as "hasPassword", ${todaySql}::text as today from core.customers c where c.organization_id = $1 and c.id = $2`, [staff.organization, id]);
    if (!customer || !exams.length) throw new Refusal(404, 'Tutor não encontrado.');
    const { rows: contacts } = await db.query(`select ${contactSql} as contact
      from exams.contacts k join exams.exams e on e.organization_id = k.organization_id and e.id = k.exam_id
      join core.memberships m on m.organization_id = k.organization_id and m.user_id = k.created_by
      where k.organization_id = $1 and e.customer_id = $2 order by k.created_at desc, k.id limit ${fileLimit}`, [staff.organization, id]);
    return { ...customer, exams, contacts: contacts.map((row) => row.contact) } as unknown as CustomerFile;
  }),
  staffRoute('POST', '/api/exams/customer/name', 'core.customers', async (db, request) => {
    const { id, version, name } = await readJson(request);
    const { rows } = await db.query('select core.rename_customer($1, $2, $3) as version', [id, version, name ?? null]);
    return { version: Number(rows[0]!.version) };
  }),
  // Pedidos do tutor sobre os próprios dados: levar uma cópia ou apagar tudo.
  staffRoute('POST', '/api/exams/customer/export', 'core.customers', async (db, request) =>
    (await db.query('select exams.export_customer($1) as data', [(await readJson(request)).id])).rows[0]!.data as CustomerData),
  staffRoute('POST', '/api/exams/customer/erase', 'core.manage', async (db, request, _staff, { files }) => {
    const { id, reason } = await readJson(request);
    const { rows } = await db.query('select exams.erase_customer($1, $2) as files', [id, reason ?? null]);
    // Antes de confirmar a transação: se os arquivos não saírem, o cadastro continua e dá para tentar de novo.
    await files.remove(rows[0]!.files as string[]);
    return { ok: true };
  }),
  staffRoute('POST', '/api/exams/contacts', 'core.links', async (db, request) => {
    const { exam, kind, note, followUpOn } = await readJson(request);
    await db.query('select exams.log_contact($1, $2, $3, $4)', [exam, kind, note ?? null, followUpOn ?? null]);
    return { ok: true };
  }),
  staffRoute('POST', '/api/exams/chase', 'exams.view_all', async (db, request) => {
    const { exams } = await readJson(request);
    if (!Array.isArray(exams)) throw new Refusal(400, 'Escolha os exames.', 'invalid');
    await db.query('select exams.chase($1)', [exams]);
    return { ok: true };
  }),
];
