import type { Session } from '@fluy/contracts/api';
import { minimumPassword } from '@fluy/contracts/permissions';
import type { Tokens } from './auth.ts';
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

async function authenticate(request: Request, services: Services): Promise<{ user: string; renewed: Tokens | null }> {
  const access = readCookie(request, accessCookie);
  const current = access && (await services.auth.user(access));
  if (current) return { user: current, renewed: null };
  const refresh = readCookie(request, refreshCookie);
  const renewed = refresh ? await services.auth.refresh(refresh) : null;
  const user = renewed && (await services.auth.user(renewed.access));
  if (!user) throw new Refusal(401, 'Entre de novo para continuar.', 'signed_out');
  return { user, renewed };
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
      const { user, renewed } = await authenticate(request, services);
      const organization = request.headers.get('x-fluy-organization') ?? '';
      const respond = async () => {
        const prepared = (await prepare?.(request, services)) as P;
        const result = await transaction(services, async (db) => {
          await db.query('select core.set_staff_context($1, $2)', [organization, user]);
          await db.query('select core.require_permission($1)', [permission]);
          return work(db, request, { user, organization }, services, prepared);
        });
        return result instanceof Response ? result : json(result);
      };
      if (!renewed) return respond();
      // A sessão renovada precisa chegar ao navegador mesmo se a operação for recusada: o código antigo já foi gasto.
      try {
        return writeCookies(await respond(), renewed);
      } catch (error) {
        if (error instanceof Refusal) return writeCookies(json({ error: error.message, code: error.code }, error.status), renewed);
        throw error;
      }
    },
  };
}

async function sessionOf(services: Services, user: string): Promise<Session> {
  const { rows } = await transaction(services, (db) => db.query('select core.staff_organizations($1) as list', [user]));
  return { user, organizations: rows[0]!.list as Session['organizations'] };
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
      const { email, password } = await readJson(request);
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password || email.length > 254 || password.length > 256) {
        throw new Refusal(400, 'Informe e-mail e senha.', 'invalid');
      }
      const tokens = await services.auth.signIn(email.trim(), password);
      const user = tokens && (await services.auth.user(tokens.access));
      if (!user) throw new Refusal(401, 'E-mail ou senha incorretos.', 'signed_out');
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
      await services.auth.recover(email.trim());
      // A mesma resposta com ou sem conta.
      return json({ ok: true });
    },
  },
  {
    method: 'POST', path: '/api/password',
    async handle(request, services) {
      const { kind, code, password } = await readJson(request);
      await limitAttempts(request, services);
      // Conferido antes, porque o código do e-mail só serve uma vez.
      if (typeof password !== 'string' || password.length < minimumPassword || password.length > 72) {
        throw new Refusal(400, `A senha precisa ter de ${minimumPassword} a 72 caracteres.`, 'invalid');
      }
      const valid = (kind === 'invite' || kind === 'recovery') && typeof code === 'string' && code.length <= 200;
      const tokens = valid ? await services.auth.setPassword(kind, code, password) : null;
      if (!tokens) throw new Refusal(400, 'Este link venceu ou já foi usado. Peça outro em "Esqueci a senha".', 'invalid');
      return writeCookies(json({ ok: true }), tokens);
    },
  },
];
