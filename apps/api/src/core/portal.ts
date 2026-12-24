import type { PortalContacts, PortalEntry, PortalStep } from '@fluy/contracts/api';
import { normalizeCpf } from '@fluy/contracts/document';
import { normalizePhone } from '@fluy/contracts/phone';
import { easyPin, isPin } from '@fluy/contracts/pin';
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

/** Rota de quem entrou por link ou por código. A empresa e o cliente vêm da sessão, nunca do pedido. */
export function portalRoute(path: string, work: (db: Queryable, session: Uint8Array, request: Request, services: Services) => Promise<unknown>): Route {
  return {
    method: 'GET', path,
    async handle(request, services) {
      const session = await sessionHash(request);
      const signedOut = () => new Refusal(401, 'Entre para ver os exames.', 'signed_out');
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

async function limitAttempts(request: Request, services: Services): Promise<void> {
  if (!(await services.allowLogin(`portal:${request.headers.get('cf-connecting-ip') ?? 'desconhecido'}`))) {
    throw new Refusal(429, 'Muitas tentativas. Aguarde um minuto.');
  }
}

export const portalRoutes: readonly Route[] = [
  {
    method: 'POST', path: '/api/portal/enter',
    async handle(request, services) {
      await limitAttempts(request, services);
      const { phone, document, password, customer } = await readJson(request);
      const number = typeof phone === 'string' ? normalizePhone(phone) : null;
      const cpf = typeof document === 'string' ? normalizeCpf(document) : null;
      if (!number || (password === undefined ? !cpf : !isPin(password) || (document !== undefined && !cpf))) throw new Refusal(400, 'Informe o WhatsApp e o CPF ou a senha.', 'invalid');
      // CPF e senha juntos: é o primeiro acesso, e a senha está sendo criada.
      if (cpf && isPin(password) && easyPin(password, number, cpf)) throw new Refusal(400, 'Esta senha é fácil de adivinhar. Escolha outra, sem sequência e sem números do seu WhatsApp ou CPF.', 'invalid');
      const session = createCode();
      const { rows } = await transaction(services, async (db) => db.query('select core.enter_customer($1, $2, $3, $4, $5, $6) as entry',
        [number, cpf, cpf ? null : password, cpf ? password ?? null : null, await hashCode(session), customer ?? null]));
      const entry = rows[0]!.entry as PortalEntry | PortalStep | { blocked: true; minutes: number } | null;
      // A mesma resposta com ou sem cadastro neste número.
      if (!entry) throw new Refusal(401, cpf ? 'WhatsApp ou CPF não confere. Se estiverem certos, peça à clínica para conferir o seu cadastro.' : 'WhatsApp ou senha não confere. Se esqueceu a senha, peça à clínica para liberar uma nova.', 'signed_out');
      if ('blocked' in entry) {
        const { minutes } = entry;
        const wait = minutes > 90 ? `${Math.ceil(minutes / 60)} horas` : minutes === 1 ? '1 minuto' : `${minutes} minutos`;
        throw new Refusal(429, `Muitas tentativas com este número. Tente de novo em ${wait} ou fale com a clínica.`);
      }
      if (!('organization' in entry)) return json(entry);
      const response = json(entry);
      writeCookie(response, sessionCookie, session, 30);
      return response;
    },
  },
  {
    method: 'DELETE', path: '/api/portal/session',
    async handle(request, services) {
      const session = await sessionHash(request);
      if (session) await transaction(services, (db) => db.query('select core.close_customer_session($1)', [session]));
      const response = json({ ok: true });
      writeCookie(response, sessionCookie, undefined, 0);
      return response;
    },
  },
  {
    method: 'POST', path: '/api/portal/open',
    async handle(request, services) {
      await limitAttempts(request, services);
      // O código chega no corpo do pedido: no endereço ele fica depois do #, que o navegador não envia ao servidor.
      const { code } = await readJson(request);
      const session = createCode();
      const parameters = typeof code === 'string' && codePattern.test(code) ? [await hashCode(code), await sessionHash(request), await hashCode(session)] : null;
      const entry = parameters && (await transaction(services, (db) => db.query('select core.open_access_link($1, $2, $3) as entry', parameters))).rows[0]!.entry as PortalEntry & { reused: boolean } | null;
      // Quem tem um link que já valeu recebe o contato da clínica para pedir outro.
      if (!entry) {
        const known = parameters && (await transaction(services, (db) => db.query('select core.link_contacts($1) as contacts', [parameters[0]]))).rows[0]!.contacts as PortalContacts | null;
        return json({ error: 'Este link não funciona mais. Entre com o seu WhatsApp ou peça um link novo à clínica.', ...(known && { details: known }) }, 404);
      }
      const { reused, ...shown } = entry;
      const response = json(shown);
      if (!reused) writeCookie(response, sessionCookie, session, 30);
      return response;
    },
  },
];
