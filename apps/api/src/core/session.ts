import { createHash } from 'node:crypto';
import type { Session } from '@fluy/contracts/api';
import { isUsername, loginEmail, loginOf } from '@fluy/contracts/login';
import { minimumPassword } from '@fluy/contracts/permissions';
import type { Account, Tokens } from './auth.ts';
import { transaction } from './database.ts';
import { json, readJson, Refusal } from './http.ts';
import type { Route } from './router.ts';
import type { Queryable, Services } from './services.ts';

const accessCookie = '__Host-fluy-access';
const refreshCookie = '__Host-fluy-refresh';

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, value] = part.trim().split('=', 2);
    if (key === name && value) return value;
  }
  return undefined;
}

export function writeCookie(response: Response, name: string, value: string | undefined, days: number): void {
  response.headers.append('set-cookie', `${name}=${value ?? ''}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${value ? 60 * 60 * 24 * days : 0}`);
}

// O JavaScript da página não lê os códigos de sessão. Tokens do Supabase só têm caracteres válidos em cookie.
function writeCookies(response: Response, tokens: Tokens | null): Response {
  for (const [name, value] of [[accessCookie, tokens?.access], [refreshCookie, tokens?.refresh]] as const) writeCookie(response, name, value, 7);
  return response;
}

async function authenticate(request: Request, services: Services): Promise<{ user: Account; renewed: Tokens | null }> {
  const access = readCookie(request, accessCookie);
  const current = access && (await services.auth.user(access));
  if (current) return { user: current, renewed: null };
  const refresh = readCookie(request, refreshCookie);
  const renewed = refresh ? await services.auth.refresh(refresh) : null;
  const user = renewed && (await services.auth.user(renewed.access));
  if (!user) throw new Refusal(401, 'Entre de novo para continuar.', 'signed_out');
  return { user, renewed };
}

/** A sessão renovada precisa chegar ao navegador mesmo se a operação for recusada: o código antigo já foi gasto. */
async function keepSession(renewed: Tokens | null, respond: () => Promise<Response>): Promise<Response> {
  if (!renewed) return respond();
  try {
    return writeCookies(await respond(), renewed);
  } catch (error) {
    if (error instanceof Refusal) return writeCookies(json({ error: error.message, code: error.code }, error.status), renewed);
    throw error;
  }
}

/** Rota de equipe: confere login, empresa e permissão antes de qualquer consulta. */
export function staffRoute<P = undefined>(
  method: Route['method'], path: string, permission: string,
  work: (db: Queryable, request: Request, staff: { user: string; organization: string }, services: Services, prepared: P) => Promise<unknown>,
  /** Parte demorada, como receber um arquivo, feita antes de abrir a transação. */
  prepare?: (request: Request, services: Services) => Promise<P>,
): Route {
  return {
    method, path,
    async handle(request, services) {
      const { user: { id: user, temporary }, renewed } = await authenticate(request, services);
      const organization = request.headers.get('x-fluy-organization') ?? '';
      const respond = async () => {
        if (temporary) throw new Refusal(403, 'Crie a sua senha para continuar.', 'denied');
        const prepared = (await prepare?.(request, services)) as P;
        const result = await transaction(services, async (db) => {
          await db.query('select core.set_staff_context($1, $2)', [organization, user]);
          await db.query('select core.require_permission($1)', [permission]);
          return work(db, request, { user, organization }, services, prepared);
        });
        return result instanceof Response ? result : json(result);
      };
      return keepSession(renewed, respond);
    },
  };
}

async function sessionOf(services: Services, { id, email, temporary }: Account): Promise<Session> {
  const { rows } = await transaction(services, (db) => db.query('select core.staff_organizations($1) as list', [id]));
  return { user: id, login: loginOf(email), mustChangePassword: temporary, organizations: rows[0]!.list as Session['organizations'] };
}

// Regra igual para toda senha nova. O limite de 72 é do servidor de login.
export function validPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < minimumPassword || password.length > 72) {
    throw new Refusal(400, `A senha precisa ter de ${minimumPassword} a 72 caracteres.`, 'invalid');
  }
  return password;
}

async function limitAttempts(request: Request, services: Services): Promise<void> {
  if (!(await services.allowLogin(request.headers.get('cf-connecting-ip') ?? 'desconhecido'))) throw new Refusal(429, 'Muitas tentativas. Aguarde um minuto.');
}

export const sessionRoutes: readonly Route[] = [
  {
    method: 'GET', path: '/api/session',
    async handle(request, services) {
      const { user, renewed } = await authenticate(request, services);
      const response = json(await sessionOf(services, user));
      return renewed ? writeCookies(response, renewed) : response;
    },
  },
  {
    method: 'POST', path: '/api/session',
    async handle(request, services) {
      await limitAttempts(request, services);
      const { login, password } = await readJson(request);
      if (typeof login !== 'string' || typeof password !== 'string' || !login || !password || login.length > 254 || password.length > 256) {
        throw new Refusal(400, 'Informe usuário e senha.', 'invalid');
      }
      const email = loginEmail(login);
      // Além do limite por conexão, para quem tenta a mesma conta de vários lugares. A chave não leva o usuário legível.
      if (email && !(await services.allowLogin(`account:${createHash('sha256').update(email).digest('hex')}`))) throw new Refusal(429, 'Muitas tentativas nesta conta. Aguarde um minuto.');
      const tokens = email && (await services.auth.signIn(email, password));
      const user = tokens && (await services.auth.user(tokens.access));
      if (!user) throw new Refusal(401, 'Usuário ou senha incorretos.', 'signed_out');
      return writeCookies(json(await sessionOf(services, user)), tokens);
    },
  },
  {
    method: 'DELETE', path: '/api/session',
    async handle(request, services) {
      const access = readCookie(request, accessCookie);
      // A saída neste aparelho vale mesmo se o servidor de login não responder.
      if (access) await services.auth.signOut(access).catch(() => {});
      return writeCookies(json({ ok: true }), null);
    },
  },
  {
    method: 'POST', path: '/api/password/forgot',
    async handle(request, services) {
      const { email } = await readJson(request);
      await limitAttempts(request, services);
      if (typeof email !== 'string' || !email || email.length > 254) throw new Refusal(400, 'Informe o e-mail.', 'invalid');
      const address = loginEmail(email);
      if (address && !isUsername(address)) await services.auth.recover(address);
      // A mesma resposta com ou sem conta.
      return json({ ok: true });
    },
  },
  {
    method: 'POST', path: '/api/password',
    async handle(request, services) {
      const { code, password } = await readJson(request);
      await limitAttempts(request, services);
      // Conferido antes, porque o código do e-mail só serve uma vez.
      const chosen = validPassword(password);
      const tokens = typeof code === 'string' && code.length <= 200 ? await services.auth.setPassword(code, chosen) : null;
      if (!tokens) throw new Refusal(400, 'Este link venceu ou já foi usado. Peça outro em "Esqueci a senha".', 'invalid');
      return writeCookies(json({ ok: true }), tokens);
    },
  },
  {
    // A própria pessoa troca a senha. Com a provisória, que ela acabou de usar para entrar, a atual não é pedida de novo.
    method: 'POST', path: '/api/password/change',
    async handle(request, services) {
      const { current, password } = await readJson(request);
      await limitAttempts(request, services);
      const { user, renewed } = await authenticate(request, services);
      const changed = await keepSession(renewed, async () => {
        const chosen = validPassword(password);
        if (!user.temporary && (typeof current !== 'string' || !current || current.length > 256 || !(await services.auth.signIn(user.email, current)))) {
          throw new Refusal(400, 'A senha atual não confere.', 'invalid');
        }
        if (await services.auth.signIn(user.email, chosen)) throw new Refusal(400, 'Escolha uma senha diferente da atual.', 'invalid');
        if (!(await services.auth.update(user.id, { password: chosen, temporary: false }))) throw new Refusal(400, 'Esta senha não foi aceita. Escolha outra.', 'invalid');
        return json({ ok: true });
      });
      // A troca encerra todas as sessões, inclusive esta: a pessoa continua com uma nova.
      return changed.ok ? writeCookies(json({ ok: true }), await services.auth.signIn(user.email, password as string)) : changed;
    },
  },
];
