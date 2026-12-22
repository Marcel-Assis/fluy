import { isPermission } from '@fluy/contracts/permissions';
import { readJson, Refusal } from './http.ts';
import type { Route } from './router.ts';
import { staffRoute } from './session.ts';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const administrationRoutes: readonly Route[] = [
  staffRoute('GET', '/api/settings', 'core.manage', async (db) => (await db.query('select core.administration() as r')).rows[0]!.r),
  staffRoute('POST', '/api/settings/organization', 'core.manage', async (db, request) => {
    const { name, brandColor, shareCustomers } = await readJson(request);
    await db.query('select core.save_organization($1, $2, $3)', [name, brandColor ?? null, shareCustomers === true]);
    return { ok: true };
  }),
  staffRoute('POST', '/api/settings/units', 'core.manage', async (db, request) => {
    const { id, name, active } = await readJson(request);
    return { id: (await db.query('select core.save_unit($1, $2, $3) as id', [id ?? null, name, active !== false])).rows[0]!.id };
  }),
  staffRoute('POST', '/api/settings/people', 'core.manage', async (db, request, _staff, { auth }) => {
    const { id, email, name, active, allUnits, unitIds, permissions } = await readJson(request);
    // Tudo é conferido antes do convite, para não mandar e-mail por causa de um cadastro que seria recusado.
    if (typeof name !== 'string' || !name.trim() || name.length > 120) throw new Refusal(400, 'Informe o nome.', 'invalid');
    if (!Array.isArray(permissions) || !permissions.every(isPermission)) throw new Refusal(400, 'Permissão inválida.', 'invalid');
    if (!Array.isArray(unitIds) || (!allUnits && !unitIds.length)) throw new Refusal(400, 'Escolha pelo menos uma unidade.', 'invalid');
    let user = id as string | undefined;
    if (!user) {
      if (typeof email !== 'string' || email.length > 254 || !emailPattern.test(email.trim())) throw new Refusal(400, 'Confira o e-mail.', 'invalid');
      // Sem convite quando a pessoa já tem conta com senha, por exemplo em outra clínica.
      user = (await auth.invite(email.trim())) ?? ((await db.query('select core.user_by_email($1) as id', [email])).rows[0]!.id as string | undefined);
      if (!user) throw new Refusal(503, 'Não foi possível criar o acesso. Tente de novo em instantes.');
    }
    await db.query('select core.save_member($1, $2, $3, $4, $5, $6, $7)', [user, !id, name, active !== false, allUnits === true, unitIds, permissions]);
    return { id: user };
  }),
];
