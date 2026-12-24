import { Client } from 'pg';
import { handle } from './app.ts';
import { supabaseAuth } from './core/auth.ts';
import { r2Copies, runBackup, type Bucket } from './core/backup.ts';
import { supabaseFiles } from './core/files.ts';
import { Refusal } from './core/http.ts';
import { resendMailer } from './core/mail.ts';
import { purgeExpired } from './core/purge.ts';
import type { Services } from './core/services.ts';
import { sendDailyNotices } from './modules/exams/daily.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  // Ausentes até existir um projeto Supabase do Fluy; sem elas, só a página e /api/health respondem.
  HYPERDRIVE?: { connectionString: string };
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  // Endereço público, chave e remetente do aviso diário. Sem os três, nenhum e-mail sai.
  APP_URL?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  // Balde privado das cópias de segurança. Sem ele, nada é copiado e o alerta dispara.
  BACKUPS?: Bucket;
  LOGIN_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** Limpeza e avisos, às 7h de Brasília. */
const dailyCron = '0 10 * * *';

const unavailable = () => { throw new Refusal(503, 'O sistema ainda não foi configurado.'); };

function servicesOf(env: Env): Services {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SECRET_KEY: secret, HYPERDRIVE: database, LOGIN_LIMIT: limiter } = env;
  return {
    auth: url && key ? supabaseAuth(url, key, secret) : {
      signIn: unavailable, refresh: unavailable, user: unavailable, signOut: unavailable, create: unavailable, update: unavailable, discard: unavailable, retire: unavailable, recover: unavailable, setPassword: unavailable,
    },
    files: url && secret ? supabaseFiles(url, secret, 'exams') : { put: unavailable, get: unavailable, remove: unavailable },
    // Sem antivírus, por decisão do fundador (P029): valem só o login da equipe e a conferência de formato em receiveFile.
    scan: async () => true,
    async connect() {
      if (!database) return unavailable();
      const client = new Client({ connectionString: database.connectionString, connectionTimeoutMillis: 5_000, query_timeout: 15_000 });
      await client.connect();
      return client;
    },
    allowLogin: async (id) => (limiter ? (await limiter.limit({ key: id })).success : unavailable()),
  };
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, servicesOf(env), (asset) => env.ASSETS.fetch(asset)),
  /** Tarefas nos horários de wrangler.jsonc: a de cada hora é só da cópia de segurança. */
  async scheduled(event: { cron: string }, env: Env): Promise<void> {
    const { APP_URL: address, RESEND_API_KEY: key, MAIL_FROM: from } = env;
    const services = servicesOf(env);
    if (event.cron !== dailyCron) {
      if (env.HYPERDRIVE && env.BACKUPS) await runBackup(services, r2Copies(env.BACKUPS));
      return;
    }
    // A limpeza não pode impedir os avisos, nem o contrário.
    if (env.HYPERDRIVE) await purgeExpired(services).catch(() => console.error('Falha na limpeza diária'));
    if (address && key && from) await sendDailyNotices(services, resendMailer(key, from), address);
  },
};
