import { Refusal } from './http.ts';

export interface Tokens { access: string; refresh: string }
export interface AuthClient {
  signIn(email: string, password: string): Promise<Tokens | null>;
  refresh(token: string): Promise<Tokens | null>;
  /** Pergunta ao servidor de login a cada pedido, para que uma conta bloqueada perca o acesso logo. */
  user(access: string): Promise<string | null>;
  signOut(access: string): Promise<void>;
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Login pelo Supabase Auth. Não há cadastro aberto: contas são criadas pela administração. */
export function supabaseAuth(url: string, publishableKey: string, fetcher: typeof fetch = fetch): AuthClient {
  async function call(path: string, access?: string, body?: object): Promise<Record<string, unknown> | null> {
    let response: Response;
    try {
      response = await fetcher(new URL(`/auth/v1/${path}`, url), {
        method: body ? 'POST' : 'GET',
        headers: { apikey: publishableKey, 'content-type': 'application/json', ...(access && { authorization: `Bearer ${access}` }) },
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
  return {
    signIn: async (email, password) => tokens(await call('token?grant_type=password', undefined, { email, password })),
    refresh: async (token) => tokens(await call('token?grant_type=refresh_token', undefined, { refresh_token: token })),
    user: async (access) => {
      const id = (await call('user', access))?.id;
      return typeof id === 'string' && uuid.test(id) ? id : null;
    },
    signOut: async (access) => { await call('logout?scope=local', access, {}); },
  };
}
