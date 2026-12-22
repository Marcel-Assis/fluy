// Reprova imports que quebram as fronteiras de docs/arquitetura-modulos.md.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const importPattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

/** Área de um arquivo a partir do caminho relativo à raiz do repositório. */
export function areaOf(path) {
  const parts = path.split(/[\\/]/);
  if (parts[0] === 'packages') return { app: `packages/${parts[1]}`, kind: 'package' };
  if (parts[0] !== 'apps') return { app: parts[0], kind: 'other' };
  const app = `apps/${parts[1]}`;
  if (parts[2] !== 'src') return { app, kind: 'root' };
  if (parts[3] === 'modules') return { app, kind: 'module', module: parts[4] };
  return { app, kind: ['core', 'portal', 'shell'].includes(parts[3]) ? parts[3] : 'root' };
}

export function violation(from, to) {
  const a = areaOf(from), b = areaOf(to);
  if (a.app !== b.app) return `importa outra aplicação por caminho relativo (${to})`;
  if (a.kind === 'module' && b.kind === 'module' && a.module !== b.module) return `módulo ${a.module} importa o módulo ${b.module}`;
  if (a.kind === 'core' && b.kind !== 'core') return `núcleo importa ${b.kind === 'module' ? `o módulo ${b.module}` : to}`;
  if (a.kind === 'module' && b.kind === 'shell') return `módulo ${a.module} importa o shell`;
  return null;
}

export function findViolations(path, source) {
  const found = [];
  for (const [, specifier] of source.matchAll(importPattern)) {
    if (specifier.startsWith('.')) {
      const problem = violation(path, relative('.', resolve(dirname(path), specifier)));
      if (problem) found.push(problem);
    } else if (/^@fluy\/(web|api)(\/|$)/.test(specifier)) found.push(`importa a aplicação ${specifier}`);
  }
  return found;
}

async function* sources(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.wrangler'].includes(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx|mts|mjs|js)$/.test(entry.name)) yield path;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let files = 0, problems = 0;
  for (const root of ['apps', 'packages']) for await (const path of sources(root)) {
    files++;
    for (const problem of findViolations(path, await readFile(path, 'utf8'))) {
      problems++;
      console.error(`${path.split(sep).join('/')}: ${problem}`);
    }
  }
  console.log(`Fronteiras: ${files} arquivos, ${problems} problema(s).`);
  if (problems || !files) process.exitCode = 1;
}
