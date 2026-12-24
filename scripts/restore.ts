// Recupera uma cópia de segurança em um projeto Supabase NOVO, já com as migrações. Passo a passo em docs/exames/copia-de-seguranca.md.
// Uso: node scripts/restore.ts <pasta com banco/ e arquivos/> [AAAA-MM-DD]
import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { detectType, supabaseFiles } from '../apps/api/src/core/files.ts';

type Row = Record<string, unknown>;
export type Copy = Map<string, Row[]>;

/** Lê uma cópia e recusa a que não chegou inteira. */
export function readCopy(text: string): Copy {
  const lines = text.split('\n').map((line) => JSON.parse(line) as { table: string; rows: Row[]; end?: true; tables?: number });
  const last = lines.pop();
  if (!last?.end || last.tables !== lines.length) throw new Error('Cópia incompleta. Use a de outro dia.');
  return new Map(lines.map(({ table, rows }) => [table, rows]));
}

const quoted = (name: string) => name.split('.').map(pg.escapeIdentifier).join('.');

/**
 * Recoloca os dados em um banco vazio e repete as exclusões de tutores que só a cópia mais nova conhece.
 * As contas da equipe precisam existir antes, com os mesmos identificadores. Devolve os arquivos que ainda são usados.
 */
export async function restoreDatabase(db: pg.ClientBase, copy: Copy, newest: Copy): Promise<string[]> {
  if ((await db.query('select 1 from core.organizations limit 1')).rowCount) throw new Error('Este banco já tem dados. Restaure só em um projeto novo.');
  await db.query('begin');
  try {
    // Sem gatilhos nem conferência de referências durante a carga: tudo na cópia é do mesmo instante.
    await db.query('set local session_replication_role = replica');
    for (const [table, rows] of copy) {
      if (table === 'auth.users' || !rows.length) continue;
      const columns = Object.keys(rows[0]!).map(pg.escapeIdentifier).join(', ');
      await db.query(`insert into ${quoted(table)} (${columns}) select ${columns} from jsonb_populate_recordset(null::${quoted(table)}, $1)`, [JSON.stringify(rows)]);
    }
    await db.query('set local session_replication_role = origin');
    const audit = 'core.audit_events';
    const known = new Set(copy.get(audit)?.map((row) => row.id));
    for (const row of newest.get(audit) ?? []) {
      if (row.action !== 'erased' || row.entity_type !== 'customer' || known.has(row.id)) continue;
      await db.query('select exams.delete_customer_data($1, $2)', [row.organization_id, row.entity_id]);
      // Quem apagou pode ter entrado na equipe depois desta cópia; a exclusão vale mesmo assim.
      await db.query(`insert into core.audit_events select r.* from jsonb_populate_record(null::core.audit_events, $1) r
        where exists (select 1 from core.memberships m where m.organization_id = r.organization_id and m.user_id = r.user_id)`, [JSON.stringify(row)]);
    }
    const files = (await db.query('select object_key from backup.stored_files()')).rows.map((row) => row.object_key as string);
    await db.query('commit');
    return files;
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

async function main([folder, day]: string[]) {
  const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY: key } = process.env;
  if (!folder || !DATABASE_URL || !SUPABASE_URL || !key) throw new Error('Informe a pasta da cópia, DATABASE_URL, SUPABASE_URL e SUPABASE_SECRET_KEY.');
  const names = (await readdir(join(folder, 'banco'))).filter((name) => name.endsWith('.json')).sort();
  const latest = names.at(-1), chosen = day ? `${day}.json` : latest;
  if (!latest || !chosen || !names.includes(chosen)) throw new Error('Cópia não encontrada na pasta.');
  const load = async (name: string) => readCopy(await readFile(join(folder, 'banco', name), 'utf8'));
  const copy = await load(chosen);
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    if ((await db.query('select 1 from core.organizations limit 1')).rowCount) throw new Error('Este banco já tem dados. Restaure só em um projeto novo.');
    // Senha aleatória que ninguém conhece: a administração cria uma provisória para cada pessoa.
    for (const { id, email } of copy.get('auth.users') ?? []) {
      if ((await db.query('select 1 from auth.users where id = $1', [id])).rowCount) continue;
      const response = await fetch(new URL('/auth/v1/admin/users', SUPABASE_URL), {
        method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ id, email, password: randomBytes(32).toString('base64url'), email_confirm: true, app_metadata: { temporary_password: true } }),
      });
      if (!response.ok || ((await response.json()) as { id?: string }).id !== id) throw new Error('Uma conta da equipe não foi recriada. Nada foi restaurado.');
    }
    const files = await restoreDatabase(db, copy, chosen === latest ? copy : await load(latest));
    const store = supabaseFiles(SUPABASE_URL, key, 'exams');
    let missing = 0;
    for (const name of files) {
      try {
        const bytes = new Uint8Array(await readFile(join(folder, 'arquivos', name)));
        await store.put(name, bytes, detectType(bytes)!);
      } catch {
        missing++;
        console.error(`Arquivo não restaurado: ${name}`);
      }
    }
    console.log(`Cópia de ${chosen.slice(0, 10)} restaurada: ${files.length - missing} de ${files.length} arquivos.`);
    if (missing) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
