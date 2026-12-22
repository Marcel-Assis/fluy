import { transaction } from '../../core/database.ts';
import type { Mailer } from '../../core/mail.ts';
import type { Services } from '../../core/services.ts';

interface Item { pet: string; type: string; dueOn: string; responsible: string }
export interface DailyNotice {
  organization_id: string; user_id: string; day: string; email: string; person: string; organization: string;
  /** O que a pessoa precisa enviar: atrasados e os que vencem no dia. */
  own: Item[];
  /** Atrasados do restante da equipe, só para quem administra. */
  team: Item[];
}

const plural = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
const line = ({ pet, type, dueOn }: Item) => `- ${pet}, ${type}, prazo ${dueOn.slice(8)}/${dueOn.slice(5, 7)}`;

/** Texto simples, sem nome nem celular do tutor. */
export function dailyMail({ day, person, organization, own, team }: DailyNotice, address: string): { subject: string; text: string } {
  const late = own.filter((item) => item.dueOn < day), today = own.filter((item) => item.dueOn >= day);
  const byPerson = [...new Set(team.map((item) => item.responsible))].map((name) => {
    const items = team.filter((item) => item.responsible === name);
    return `${name}, ${plural(items.length, 'atrasado', 'atrasados')}:\n${items.map(line).join('\n')}`;
  });
  const parts = [
    late.length && plural(late.length, 'resultado atrasado', 'resultados atrasados'),
    today.length && plural(today.length, 'vence hoje', 'vencem hoje'),
    !own.length && plural(team.length, 'resultado atrasado na equipe', 'resultados atrasados na equipe'),
  ].filter(Boolean).join(' e ');
  return {
    subject: `${organization}: ${parts}`,
    text: [
      `Olá, ${person}!`,
      late.length && `Atrasados:\n${late.map(line).join('\n')}`,
      today.length && `Vencem hoje:\n${today.map(line).join('\n')}`,
      byPerson.length && `Atrasados da equipe\n\n${byPerson.join('\n\n')}`,
      `Abrir a lista: ${address}`,
    ].filter(Boolean).join('\n\n'),
  };
}

/** Quem não tem pendência não recebe nada. Um envio que falha não impede os outros e fica livre para nova tentativa no mesmo dia. */
export async function sendDailyNotices(services: Services, send: Mailer, address: string): Promise<number> {
  const notices = (await transaction(services, (db) => db.query(
    'select organization_id, user_id, day::text, email, person, organization, own, team from exams.claim_daily_notices()'))).rows as unknown as DailyNotice[];
  let sent = 0;
  for (const notice of notices) {
    const id = [notice.organization_id, notice.user_id, notice.day];
    try {
      await send({ to: notice.email, key: id.join('/'), ...dailyMail(notice, address) });
      sent++;
    } catch {
      // Sem e-mail nem nome no registro de erros.
      console.error('Falha no aviso diário');
      await transaction(services, (db) => db.query('select exams.release_daily_notice($1, $2, $3)', id));
    }
  }
  return sent;
}
