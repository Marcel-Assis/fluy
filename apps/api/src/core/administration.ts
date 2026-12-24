import type { OrganizationSettings } from '@fluy/contracts/api';
import { isUsername, loginEmail } from '@fluy/contracts/login';
import { isPermission } from '@fluy/contracts/permissions';
import { normalizeContactPhone, normalizePhone } from '@fluy/contracts/phone';
import { backupStatus } from './backup.ts';
import { readJson, Refusal } from './http.ts';
import type { Route } from './router.ts';
import type { Queryable } from './services.ts';
import { staffRoute, validPassword } from './session.ts';

const invalidLogin = 'O usuário precisa ter de 3 a 30 letras sem acento, números, ponto, hífen ou sublinhado. Também pode ser um e-mail.';
const userByEmail = async (db: Queryable, email: string) => ((await db.query('select core.user_by_email($1) as id', [email])).rows[0]!.id ?? undefined) as string | undefined;
const taken = () => new Refusal(409, 'Este usuário já existe. Escolha outro, por exemplo com um número no final.', 'invalid');

export const administrationRoutes: readonly Route[] = [
  staffRoute('GET', '/api/settings', 'core.manage', async (db) => {
    const { r, phones } = (await db.query('select core.administration() as r, core.member_phones() as phones')).rows[0] as { r: OrganizationSettings; phones: Record<string, string> };
    return { ...r, people: r.people.map((item) => ({ ...item, phone: phones[item.id] ?? null })), backup: await backupStatus(db) } satisfies OrganizationSettings;
  }),
  staffRoute('POST', '/api/settings/organization', 'core.manage', async (db, request) => {
    const { name, brandColor, shareCustomers, privacyNotice } = await readJson(request);
    await db.query('select core.save_organization($1, $2, $3, $4)', [name, brandColor ?? null, shareCustomers === true, privacyNotice ?? null]);
    return { ok: true };
  }),
  staffRoute('POST', '/api/settings/units', 'core.manage', async (db, request) => {
    const { id, name, active, phone } = await readJson(request);
    const contact = typeof phone === 'string' && phone.trim() ? normalizeContactPhone(phone) : null;
    if (phone && !contact) throw new Refusal(400, 'Confira o WhatsApp da unidade, com DDD.', 'invalid');
    return { id: (await db.query('select core.save_unit($1, $2, $3, $4) as id', [id ?? null, name, active !== false, contact])).rows[0]!.id };
  }),
  staffRoute('POST', '/api/settings/people', 'core.manage', async (db, request, _staff, { auth }) => {
    const { id, login, password, name, active, allUnits, unitIds, permissions, phone } = await readJson(request);
    // Tudo é conferido antes de criar a conta, que fica em outro servidor e não volta atrás com a transação.
    if (typeof name !== 'string' || !name.trim() || name.length > 120) throw new Refusal(400, 'Informe o nome.', 'invalid');
    if (!Array.isArray(permissions) || !permissions.every(isPermission)) throw new Refusal(400, 'Permissão inválida.', 'invalid');
    if (!Array.isArray(unitIds) || (!allUnits && !unitIds.length)) throw new Refusal(400, 'Escolha pelo menos uma unidade.', 'invalid');
    const email = typeof login === 'string' ? loginEmail(login) : null;
    if (!email && (!id || login !== undefined)) throw new Refusal(400, invalidLogin, 'invalid');
    // Sem o campo, o número guardado continua como está; vazio, sai.
    const whatsapp = typeof phone === 'string' && phone.trim() ? normalizePhone(phone) : null;
    if (phone && !whatsapp) throw new Refusal(400, 'Confira o WhatsApp da pessoa: DDD e 9 números.', 'invalid');
    const save = async (user: unknown) => {
      await db.query('select core.save_member($1, $2, $3, $4, $5, $6, $7)', [user, !id, name, active !== false, allUnits === true, unitIds, permissions]);
      if (phone !== undefined) await db.query('select core.set_member_phone($1, $2)', [user, whatsapp]);
    };
    if (id) {
      await save(id);
      if (email) {
        const owner = await userByEmail(db, email);
        if (owner && owner !== id) throw taken();
        if (!owner) {
          await db.query("select core.change_account($1, 'login_changed')", [id]);
          if (!(await auth.update(id as string, { email }))) throw new Refusal(400, 'Este usuário não foi aceito. Escolha outro.', 'invalid');
        }
      }
      return { id };
    }
    const chosen = validPassword(password);
    const existing = await userByEmail(db, email!);
    // Usuário é de uma clínica só. Um e-mail pode ser de quem já trabalha em outra, e continua com a senha que tem.
    if (existing && isUsername(email!)) throw taken();
    if (existing) {
      await save(existing);
      return { id: existing, existing: true };
    }
    const created = await auth.create(email!, chosen);
    if (!created) throw new Refusal(400, 'Este usuário ou esta senha não foi aceito. Tente outro.', 'invalid');
    try {
      await save(created);
    } catch (error) {
      await auth.discard(created).catch(() => {});
      throw error;
    }
    return { id: created };
  }),
  staffRoute('POST', '/api/settings/people/password', 'core.manage', async (db, request, staff, { auth }) => {
    const { id, password } = await readJson(request);
    if (id === staff.user) throw new Refusal(400, 'Para trocar a sua senha, use "Conta".', 'invalid');
    const chosen = validPassword(password);
    await db.query("select core.change_account($1, 'password_reset')", [id]);
    if (!(await auth.update(id as string, { password: chosen, temporary: true }))) throw new Refusal(400, 'Esta senha não foi aceita. Escolha outra.', 'invalid');
    return { ok: true };
  }),
  staffRoute('POST', '/api/settings/people/remove', 'core.manage', async (db, request, _staff, { auth }) => {
    const { id } = await readJson(request);
    const last = (await db.query('select core.remove_member($1) as last', [id])).rows[0]!.last;
    if (last && !(await auth.retire(id as string))) throw new Refusal(503, 'Não foi possível encerrar a conta. Tente de novo em instantes.');
    return { ok: true };
  }),
];
