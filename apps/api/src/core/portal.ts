import type { PortalContacts, PortalEntry } from '@fluy/contracts/api';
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

export const portalRoutes: readonly Route[] = [
  {
    method: 'POST', path: '/api/portal/open',
    async handle(request, services) {
      if (!(await services.allowLogin(`portal:${request.headers.get('cf-connecting-ip') ?? 'desconhecido'}`))) {
        throw new Refusal(429, 'Muitas tentativas. Aguarde um minuto.');
      }
      // O código chega no corpo do pedido: no endereço ele fica depois do #, que o navegador não envia ao servidor.
      const { code } = await readJson(request);
      const session = createCode();
      const parameters = typeof code === 'string' && codePattern.test(code) ? [await hashCode(code), await sessionHash(request), await hashCode(session)] : null;
      const entry = parameters && (await transaction(services, (db) => db.query('select core.open_access_link($1, $2, $3) as entry', parameters))).rows[0]!.entry as PortalEntry & { reused: boolean } | null;
      // Quem tem um link que já valeu recebe o contato da clínica para pedir outro.
      if (!entry) {
        const known = parameters && (await transaction(services, (db) => db.query('select core.link_contacts($1) as contacts', [parameters[0]]))).rows[0]!.contacts as PortalContacts | null;
        return json({ error: 'Este link não funciona mais. Peça um novo à clínica.', ...(known && { details: known }) }, 404);
      }
      const { reused, ...shown } = entry;
      const response = json(shown);
      if (!reused) writeCookie(response, sessionCookie, session, 30);
      return response;
    },
  },
];
