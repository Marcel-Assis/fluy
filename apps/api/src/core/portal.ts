import { transaction } from './database.ts';
import { json, readJson, Refusal } from './http.ts';
import type { Route } from './router.ts';
import type { Queryable, Services } from './services.ts';
import { readCookie, writeCookie } from './session.ts';

const sessionCookie = '__Host-fluy-portal';
const codePattern = /^[\w-]{43}$/;

/** Código aleatório de 256 bits. O banco recebe só o hash. */
export function createCode(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export const hashCode = async (code: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));

async function sessionHash(request: Request): Promise<Uint8Array | null> {
  const code = readCookie(request, sessionCookie);
  return code && codePattern.test(code) ? hashCode(code) : null;
}

/** Rota de quem entrou por link. A empresa e o cliente vêm da sessão, nunca do pedido. */
export function portalRoute(path: string, work: (db: Queryable, session: Uint8Array, request: Request, services: Services) => Promise<unknown>): Route {
  return {
    method: 'GET', path,
    async handle(request, services) {
      const session = await sessionHash(request);
      const signedOut = () => new Refusal(401, 'Abra o link que a clínica enviou.', 'signed_out');
      if (!session) throw signedOut();
      try {
        const result = await transaction(services, (db) => work(db, session, request, services));
        return result instanceof Response ? result : json(result);
      } catch (error) {
        throw error instanceof Refusal && error.code === 'denied' ? signedOut() : error;
      }
    },
  };
}

async function readCode(request: Request, services: Services) {
  if (!(await services.allowLogin(`portal:${request.headers.get('cf-connecting-ip') ?? 'desconhecido'}`))) {
    throw new Refusal(429, 'Muitas tentativas. Aguarde um minuto.');
  }
  const { code, name } = await readJson(request);
  // A mesma resposta para código inexistente, vencido, cancelado ou bloqueado.
  if (typeof code !== 'string' || !codePattern.test(code)) throw invalidLink();
  return { hash: await hashCode(code), name };
}
const invalidLink = () => new Refusal(404, 'Este link não funciona mais. Peça um novo à clínica.');

// O código chega no corpo do pedido: no endereço ele fica depois do #, que o navegador não envia ao servidor.
export const portalRoutes: readonly Route[] = [
  {
    method: 'POST', path: '/api/portal/open',
    async handle(request, services) {
      const { hash } = await readCode(request, services);
      const session = await sessionHash(request);
      const { rows } = await transaction(services, (db) => db.query('select core.open_access_link($1, $2) as entry', [hash, session]));
      if (!rows[0]!.entry) throw invalidLink();
      return json(rows[0]!.entry);
    },
  },
  {
    method: 'POST', path: '/api/portal/confirm',
    async handle(request, services) {
      const { hash, name } = await readCode(request, services);
      if (typeof name !== 'string' || !name.trim() || name.length > 80) throw new Refusal(400, 'Informe o nome do pet.', 'invalid');
      const session = createCode();
      const { rows } = await transaction(services, async (db) => db.query('select core.confirm_access_link($1, $2, $3) as ok', [hash, name, await hashCode(session)]));
      if (!rows[0]!.ok) throw new Refusal(403, 'Não encontramos este nome. Escreva como a clínica cadastrou. Depois de cinco erros, o link é bloqueado.', 'denied');
      const response = json({ ok: true });
      writeCookie(response, sessionCookie, session, 30);
      return response;
    },
  },
];
