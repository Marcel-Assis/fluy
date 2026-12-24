import { transaction } from './database.ts';
import type { Queryable, Services } from './services.ts';

/** Onde as cópias ficam, fora do Supabase. */
export interface CopyStore {
  /** `check` recusa um arquivo que chegou incompleto ou diferente do original. */
  put(key: string, body: string | ReadableStream | Uint8Array<ArrayBuffer>, check?: { bytes: number; sha256: string }): Promise<void>;
  keys(prefix: string): Promise<string[]>;
  remove(keys: string[]): Promise<void>;
}

const keepDays = 30;
// O plano gratuito aceita 50 chamadas externas por execução, e cada arquivo gasta uma.
const filesPerRun = 25;
const database = 'banco/', files = 'arquivos/';

export async function backupStatus(db: Queryable): Promise<{ copiedAt: string | null; late: boolean }> {
  const { copied_at, late } = (await db.query('select * from backup.status()')).rows[0]!;
  return { copiedAt: copied_at ? new Date(copied_at as string).toISOString() : null, late: late === true };
}

async function copyDatabase(services: Services, store: CopyStore, now: Date) {
  const lines = await transaction(services, async (db) => (await db.query('select backup.is_due() as due')).rows[0]!.due
    ? (await db.query('select line from backup.dump()')).rows.map((row) => row.line as string) : null, 'fluy_backup');
  if (!lines) return;
  const key = `${database}${now.toISOString().slice(0, 10)}.json`, body = lines.join('\n');
  await store.put(key, body);
  await transaction(services, (db) => db.query('select backup.record_run($1, $2)', [key, Buffer.byteLength(body)]), 'fluy_backup');
  // Só depois de uma cópia nova: se elas pararem, as antigas continuam guardadas.
  const oldest = `${database}${new Date(now.getTime() - keepDays * 86_400_000).toISOString().slice(0, 10)}.json`;
  const expired = (await store.keys(database)).filter((name) => name < oldest);
  if (expired.length) await store.remove(expired);
}

async function copyFiles(services: Services, store: CopyStore) {
  const { waiting, expired } = await transaction(services, async (db) => ({
    waiting: (await db.query('select * from backup.files_to_copy($1)', [filesPerRun])).rows as { object_key: string; checksum: string; bytes: string }[],
    expired: (await db.query('select backup.expired_files(500) as key')).rows.map((row) => row.key as string),
  }), 'fluy_backup');
  const copied: string[] = [];
  let failed = 0;
  for (const { object_key: key, checksum, bytes } of waiting) {
    try {
      const body = await services.files.get(key);
      if (!body) throw new Error('Arquivo não encontrado');
      await store.put(files + key, body, { bytes: Number(bytes), sha256: checksum });
      copied.push(key);
    } catch {
      failed++;
    }
  }
  if (expired.length) await store.remove(expired.map((key) => files + key));
  if (copied.length || expired.length) await transaction(services, async (db) => {
    await db.query('select backup.record_files($1)', [copied]);
    await db.query('select backup.forget_files($1)', [expired]);
  }, 'fluy_backup');
  if (failed) throw new Error(`${failed} arquivo(s) sem cópia`);
}

/** Roda a cada hora e copia só o que falta. Uma parte não impede a outra; o que falhar fica para a próxima hora. */
export async function runBackup(services: Services, store: CopyStore, now = new Date()): Promise<void> {
  const results = await Promise.allSettled([copyDatabase(services, store, now), copyFiles(services, store)]);
  const problems = results.flatMap((result) => result.status === 'rejected' ? [(result.reason as Error).message] : []);
  if (problems.length) throw new Error(`Falha na cópia de segurança: ${problems.join('; ')}`);
}

/** O que usamos do R2 da Cloudflare. */
export interface Bucket {
  put(key: string, body: string | ReadableStream | Uint8Array<ArrayBuffer>, options?: { sha256?: string }): Promise<unknown>;
  list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string[]): Promise<void>;
}

export function r2Copies(bucket: Bucket): CopyStore {
  return {
    async put(key, body, check) {
      if (!(body instanceof ReadableStream) || !check) return void (await bucket.put(key, body, check && { sha256: check.sha256 }));
      // O R2 só aceita um fluxo de tamanho conhecido. Esta classe só existe na Cloudflare.
      const { FixedLengthStream } = globalThis as unknown as { FixedLengthStream: new (bytes: number) => TransformStream<Uint8Array, Uint8Array> };
      const { readable, writable } = new FixedLengthStream(check.bytes);
      await Promise.all([body.pipeTo(writable), bucket.put(key, readable, { sha256: check.sha256 })]);
    },
    async keys(prefix) {
      const found: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ prefix, ...(cursor && { cursor }) });
        found.push(...page.objects.map((object) => object.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return found;
    },
    remove: (keys) => bucket.delete(keys),
  };
}
