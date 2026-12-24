import { randomBytes, randomUUID } from 'node:crypto';
import { usernameDomain } from '@fluy/contracts/login';
import { Refusal } from './http.ts';

export interface Tokens { access: string; refresh: string }
/** `temporary`: a senha foi definida pela administração e precisa ser trocada pela própria pessoa. */
export interface Account { id: string; email: string; temporary: boolean }
export interface AuthClient {
  signIn(email: string, password: string): Promise<Tokens | null>;
  refresh(token: string): Promise<Tokens | null>;
  /** Pergunta ao servidor de login a cada pedido, para que uma conta bloqueada perca o acesso logo. */
  user(access: string): Promise<Account | null>;
  signOut(access: string): Promise<void>;
  /** Cria a conta com senha provisória. Nulo se o endereço já tem conta ou a senha foi recusada. */
  create(email: string, password: string): Promise<string | null>;
  /** Muda o endereço ou a senha. Trocar a senha encerra todas as sessões da pessoa. Falso se foi recusado. */
  update(user: string, change: { email?: string; password?: string; temporary?: boolean }): Promise<boolean>;
  /** Desfaz uma conta recém-criada que não chegou a entrar na equipe. */
  discard(user: string): Promise<void>;
  /** Encerra a conta de quem saiu. Ela não é apagada, porque o histórico aponta para ela; o endereço fica livre. */
  retire(user: string): Promise<boolean>;
  /** Manda o e-mail de nova senha, se a conta existir. */
  recover(email: string): Promise<void>;
  /** Troca o código do e-mail pela senha nova. Nulo se o código venceu, já foi usado ou a senha foi recusada. */
  setPassword(code: string, password: string): Promise<Tokens | null>;
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Login pelo Supabase Auth. Não há cadastro aberto: contas são criadas pela administração. */
export function supabaseAuth(url: string, publishableKey: string, secretKey?: string, fetcher: typeof fetch = fetch): AuthClient {
  async function call(path: string, access?: string, body?: object, method = body ? 'POST' : 'GET', key = publishableKey): Promise<Record<string, unknown> | null> {
    let response: Response;
    try {
      response = await fetcher(new URL(`/auth/v1/${path}`, url), {
        method,
        headers: { apikey: key, 'content-type': 'application/json', ...(access && { authorization: `Bearer ${access}` }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new Refusal(503, 'O login está indisponível. Tente de novo em instantes.');
    }
    if (response.status === 429) throw new Refusal(429, 'Muitas tentativas. Aguarde um pouco.');
    if (response.status >= 500) throw new Refusal(503, 'O login está indisponível. Tente de novo em instantes.');
    if (!response.ok) return null;
    return response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>);
  }
  const tokens = (data: Record<string, unknown> | null): Tokens | null =>
    typeof data?.access_token === 'string' && typeof data.refresh_token === 'string'
      ? { access: data.access_token, refresh: data.refresh_token } : null;
  const admin = (path: string, method: string, body: object) => {
    if (!secretKey) throw new Refusal(503, 'O sistema ainda não foi configurado.');
    return call(`admin/users${path}`, secretKey, body, method, secretKey);
  };
  const update: AuthClient['update'] = async (user, { email, password, temporary }) => !!(await admin(`/${user}`, 'PUT', {
    ...(email && { email, email_confirm: true }), ...(password && { password }), ...(temporary !== undefined && { app_metadata: { temporary_password: temporary } }),
  }));
  return {
    signIn: async (email, password) => tokens(await call('token?grant_type=password', undefined, { email, password })),
    refresh: async (token) => tokens(await call('token?grant_type=refresh_token', undefined, { refresh_token: token })),
    user: async (access) => {
      const found = await call('user', access);
      if (typeof found?.id !== 'string' || !uuid.test(found.id)) return null;
      return { id: found.id, email: String(found.email ?? ''), temporary: (found.app_metadata as { temporary_password?: unknown } | undefined)?.temporary_password === true };
    },
    signOut: async (access) => { await call('logout?scope=local', access, {}); },
    create: async (email, password) => {
      // O endereço já entra confirmado: nenhum e-mail sai.
      const id = (await admin('', 'POST', { email, password, email_confirm: true, app_metadata: { temporary_password: true } }))?.id;
      return typeof id === 'string' && uuid.test(id) ? id : null;
    },
    update,
    discard: async (user) => { await admin(`/${user}`, 'DELETE', {}); },
    retire: (user) => update(user, { email: `saiu-${randomUUID()}${usernameDomain}`, password: randomBytes(32).toString('base64url') }),
    recover: async (email) => { await call('recover', undefined, { email }); },
    setPassword: async (code, password) => {
      const session = tokens(await call('verify', undefined, { type: 'recovery', token_hash: code }));
      const saved = session && (await call('user', session.access, { password }, 'PUT'));
      if (!saved) return null;
      if (typeof saved.id === 'string' && uuid.test(saved.id)) await update(saved.id, { temporary: false });
      // Quem trocou a senha por suspeita espera que os outros aparelhos saiam.
      await call('logout?scope=others', session.access, {});
      return session;
    },
  };
}
