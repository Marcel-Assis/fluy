import type { ExamCommand, KnownCustomer, Panel } from '@fluy/contracts/api';
import { normalizePhone } from '@fluy/contracts/phone';
import { readJson, Refusal } from '../../core/http.ts';
import type { Route } from '../../core/router.ts';
import { staffRoute } from '../../core/session.ts';

function phoneOf(value: unknown): string {
  const phone = typeof value === 'string' ? normalizePhone(value) : null;
  if (!phone) throw new Refusal(400, 'Confira o celular: DDD e 9 números.', 'invalid');
  return phone;
}

const panelSql = `
with today as (select (now() at time zone timezone)::date as day from core.organizations where id = $1)
select (select day::text from today) as today,
  (select coalesce(jsonb_agg(x order by x."dueOn" nulls last, x.pet), '[]') from (
    select e.id, e.version, e.unit_id as "unitId", u.name as unit, b.name as pet, c.name as tutor, c.phone, e.rule_snapshot->>'type_name' as type,
      coalesce(p.name, l.name) as responsible, coalesce(p.user_id = $2, false) as mine, e.stage, e.performed_on::text as "performedOn",
      coalesce(bp.name, bl.name) as performer, e.due_on::text as "dueOn"
    from exams.exams e
    join core.units u on u.organization_id = e.organization_id and u.id = e.unit_id
    join core.beneficiaries b on b.organization_id = e.organization_id and b.id = e.beneficiary_id
    join core.customers c on c.organization_id = e.organization_id and c.id = e.customer_id
    left join exams.professionals p on p.organization_id = e.organization_id and p.id = e.professional_id
    left join exams.laboratories l on l.organization_id = e.organization_id and l.id = e.laboratory_id
    left join exams.professionals bp on bp.organization_id = e.organization_id and bp.id = e.performer_professional_id
    left join exams.laboratories bl on bl.organization_id = e.organization_id and bl.id = e.performer_laboratory_id
    where e.stage not in ('published', 'cancelled')
  ) x) as exams,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from exams.exam_types where active) as types,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'mine', coalesce(user_id = $2, false)) order by name), '[]')
    from exams.professionals where active) as professionals,
  (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from exams.laboratories where active) as laboratories`;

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
    const { kind } = (command ?? {}) as Partial<ExamCommand>;
    if (kind !== 'stage' && kind !== 'perform') throw new Refusal(400, 'Operação inválida.', 'invalid');
    const { rows } = await db.query('select exams.change_exam($1, $2, $3) as version', [id, version, command]);
    return { version: Number(rows[0]!.version) };
  }),
];
