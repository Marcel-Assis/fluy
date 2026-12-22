import { Client } from 'pg';
import { handle } from './app.ts';
import { supabaseAuth } from './core/auth.ts';
import { supabaseFiles } from './core/files.ts';
import { Refusal } from './core/http.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  // Ausentes até existir um projeto Supabase do Fluy; sem elas, só a página e /api/health respondem.
  HYPERDRIVE?: { connectionString: string };
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  LOGIN_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const unavailable = () => { throw new Refusal(503, 'O sistema ainda não foi configurado.'); };

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SECRET_KEY: secret, HYPERDRIVE: database, LOGIN_LIMIT: limiter } = env;
    return handle(request, {
      auth: url && key ? supabaseAuth(url, key, secret) : {
        signIn: unavailable, refresh: unavailable, user: unavailable, signOut: unavailable, invite: unavailable, recover: unavailable, setPassword: unavailable,
      },
      files: url && secret ? supabaseFiles(url, secret, 'exams') : { put: unavailable, get: unavailable },
      // Sem antivírus, por decisão do fundador (P029): valem só o login da equipe e a conferência de formato em receiveFile.
      scan: async () => true,
      async connect() {
        if (!database) return unavailable();
        const client = new Client({ connectionString: database.connectionString, connectionTimeoutMillis: 5_000, query_timeout: 15_000 });
        await client.connect();
        return client;
      },
      allowLogin: async (id) => (limiter ? (await limiter.limit({ key: id })).success : unavailable()),
    }, (asset) => env.ASSETS.fetch(asset));
  },
};
