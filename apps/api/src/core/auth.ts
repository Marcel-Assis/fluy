import { Refusal } from './http.ts';

export interface Tokens { access: string; refresh: string }
export type PasswordCode = 'invite' | 'recovery';
export interface AuthClient {
  signIn(email: string, password: string): Promise<Tokens | null>;
  refresh(token: string): Promise<Tokens | null>;
  /** Pergunta ao servidor de login a cada pedido, para que uma conta bloqueada perca o acesso logo. */
  user(access: string): Promise<string | null>;
  signOut(access: string): Promise<void>;
  /** Cria a conta e devolve o código do link de convite, que a administração envia. Nulo se a pessoa já tem conta com senha. */
  invite(email: string): Promise<{ user: string; code: string } | null>;
  /** Código do link de nova senha, para a administração enviar a alguém da equipe. */
  passwordCode(email: string): Promise<string | null>;
  /** Manda o e-mail de nova senha, se a conta existir. */
  recover(email: string): Promise<void>;
  /** Troca o código do e-mail pela senha nova. Nulo se o código venceu, já foi usado ou a senha foi recusada. */
  setPassword(kind: PasswordCode, code: string, password: string): Promise<Tokens | null>;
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
  // Gera o link sem mandar e-mail.
  const generateLink = (type: PasswordCode, email: string) => {
    if (!secretKey) throw new Refusal(503, 'O sistema ainda não foi configurado.');
    return call('admin/generate_link', secretKey, { type, email }, 'POST', secretKey);
  };
  return {
    signIn: async (email, password) => tokens(await call('token?grant_type=password', undefined, { email, password })),
    refresh: async (token) => tokens(await call('token?grant_type=refresh_token', undefined, { refresh_token: token })),
    user: async (access) => {
      const id = (await call('user', access))?.id;
      return typeof id === 'string' && uuid.test(id) ? id : null;
    },
    signOut: async (access) => { await call('logout?scope=local', access, {}); },
    invite: async (email) => {
      const made = await generateLink('invite', email);
      return typeof made?.id === 'string' && uuid.test(made.id) && typeof made.hashed_token === 'string' ? { user: made.id, code: made.hashed_token } : null;
    },
    passwordCode: async (email) => {
      const code = (await generateLink('recovery', email))?.hashed_token;
      return typeof code === 'string' ? code : null;
    },
    recover: async (email) => { await call('recover', undefined, { email }); },
    setPassword: async (kind, code, password) => {
      const session = tokens(await call('verify', undefined, { type: kind, token_hash: code }));
      if (!session || !(await call('user', session.access, { password }, 'PUT'))) return null;
      // Quem trocou a senha por suspeita espera que os outros aparelhos saiam.
      await call('logout?scope=others', session.access, {});
      return session;
    },
  };
}
