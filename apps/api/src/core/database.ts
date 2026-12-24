import type { ErrorCode } from '@fluy/contracts/api';
import { Refusal } from './http.ts';
import type { Queryable, Services } from './services.ts';

const refusals: Record<string, [number, ErrorCode]> = {
  FL001: [409, 'choose_customer'],
  FL002: [409, 'repeated_exam'],
  FL003: [409, 'stale'],
  FL004: [409, 'key_reused'],
  '42501': [403, 'denied'],
  '22023': [400, 'invalid'],
};

/** Uma transação com o papel restrito. O contexto de equipe, quando há, vale só dentro dela. Só a cópia de segurança usa o outro papel. */
export async function transaction<T>(services: Services, work: (db: Queryable) => Promise<T>, role: 'fluy_api' | 'fluy_backup' = 'fluy_api'): Promise<T> {
  const db = await services.connect();
  try {
    await db.query('begin');
    await db.query(`set local role ${role}`);
    const result = await work(db);
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback').catch(() => {});
    const { code, message } = error as { code?: string; message: string };
    // Identificador ou data malformada vem do navegador, não é falha interna.
    if (code && ['22P02', '22007', '22008'].includes(code)) throw new Refusal(400, 'Dados inválidos.', 'invalid');
    if (code === '23505') throw new Refusal(409, 'Já existe um cadastro com este nome.', 'invalid');
    if (code === '23514' || code === '23502' || code === '23503') throw new Refusal(400, 'Dados inválidos.', 'invalid');
    const known = code ? refusals[code] : undefined;
    // Permissão de tabela também é 42501, em inglês; a mensagem própria evita expor nomes internos.
    if (known) throw new Refusal(known[0], known[1] === 'denied' ? 'Você não tem acesso a isso.' : `${message}.`, known[1]);
    throw error;
  } finally {
    await db.end();
  }
}
