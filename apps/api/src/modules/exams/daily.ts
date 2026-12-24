import { isUsername } from '@fluy/contracts/login';
import { transaction } from '../../core/database.ts';
import type { Mailer } from '../../core/mail.ts';
import type { Services } from '../../core/services.ts';

/** `day` é o prazo, a data marcada ou a publicação, conforme a lista. */
interface Item { pet: string; type: string; day: string; responsible: string }
export interface DailyNotice {
  organization_id: string; user_id: string; day: string; email: string; person: string; organization: string;
  /** O que a pessoa precisa enviar: atrasados e os que vencem no dia. */
  own: Item[];
  /** O dia marcado passou, e ninguém disse se o exame foi feito. */
  undone: Item[];
  /** Resultados prontos sem aviso ao tutor. */
  unwarned: Item[];
  /** Atrasados do restante da equipe, só para quem administra. */
  team: Item[];
}

const plural = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
const list = (items: Item[], what = 'prazo') => items.map(({ pet, type, day }) => `- ${pet}, ${type}, ${what} ${day.slice(8)}/${day.slice(5, 7)}`).join('\n');

/** Texto simples, sem nome nem celular do tutor. */
export function dailyMail({ day, person, organization, own, undone, unwarned, team }: DailyNotice, address: string): { subject: string; text: string } {
  const late = own.filter((item) => item.day < day), today = own.filter((item) => item.day >= day);
  const byPerson = [...new Set(team.map((item) => item.responsible))].map((name) => {
    const items = team.filter((item) => item.responsible === name);
    return `${name}, ${plural(items.length, 'atrasado', 'atrasados')}:\n${list(items)}`;
  });
  const parts = [
    late.length && plural(late.length, 'resultado atrasado', 'resultados atrasados'),
    today.length && plural(today.length, 'vence hoje', 'vencem hoje'),
    undone.length && `${plural(undone.length, 'exame', 'exames')} para confirmar`,
    unwarned.length && `${plural(unwarned.length, 'resultado', 'resultados')} para avisar`,
    !own.length && !undone.length && !unwarned.length && plural(team.length, 'resultado atrasado na equipe', 'resultados atrasados na equipe'),
  ].filter((part) => typeof part === 'string');
  return {
    subject: `${organization}: ${new Intl.ListFormat('pt-BR').format(parts)}`,
    text: [
      `Olá, ${person}!`,
      late.length && `Atrasados:\n${list(late)}`,
      today.length && `Vencem hoje:\n${list(today)}`,
      undone.length && `Já foi feito?\n${list(undone, 'marcado para')}`,
      unwarned.length && `Falta avisar o tutor:\n${list(unwarned, 'enviado em')}`,
      byPerson.length && `Atrasados da equipe\n\n${byPerson.join('\n\n')}`,
      `Abrir a lista: ${address}`,
    ].filter(Boolean).join('\n\n'),
  };
}

/** Quem não tem pendência não recebe nada. Um envio que falha não impede os outros e fica livre para nova tentativa no mesmo dia. */
export async function sendDailyNotices(services: Services, send: Mailer, address: string): Promise<number> {
  const notices = (await transaction(services, (db) => db.query(
    'select organization_id, user_id, day::text, email, person, organization, own, undone, unwarned, team from exams.claim_daily_notices()'))).rows as unknown as DailyNotice[];
  let sent = 0;
  for (const notice of notices) {
    // Conta com usuário não tem e-mail para receber.
    if (isUsername(notice.email)) continue;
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
