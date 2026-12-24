import { Refusal } from './http.ts';

export type MediaType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

/** Armazenamento privado. O navegador nunca recebe um endereço direto. */
export interface FileStore {
  put(key: string, bytes: Uint8Array<ArrayBuffer>, type: MediaType): Promise<void>;
  get(key: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null>;
  /** Apaga os arquivos. Falha se algum continuar guardado; o que já não existe não é erro. */
  remove(keys: string[]): Promise<void>;
}
/** Verdadeiro quando o arquivo está limpo. */
export type Scanner = (bytes: Uint8Array<ArrayBuffer>) => Promise<boolean>;

export interface Upload { bytes: Uint8Array<ArrayBuffer>; type: MediaType; checksum: Uint8Array }

const megabyte = 1024 * 1024;
const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/** Tipo pelo conteúdo. O nome e o tipo que o navegador informa não são confiáveis. */
export function detectType(bytes: Uint8Array): MediaType | null {
  const start = String.fromCharCode(...bytes.subarray(0, 12));
  if (start.startsWith('%PDF-') && text(bytes.subarray(-2048)).includes('%%EOF')) return 'application/pdf';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (start.startsWith('RIFF') && start.slice(8) === 'WEBP') return 'image/webp';
  return null;
}

async function readBytes(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new Refusal(413, `O arquivo passa de ${limit / megabyte} MB.`, 'invalid');
  if (Number(request.headers.get('content-length')) > limit) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function receiveFile(request: Request, scan: Scanner, kind: 'report' | 'image'): Promise<Upload> {
  const bytes = await readBytes(request, (kind === 'report' ? 20 : 15) * megabyte);
  const type = detectType(bytes);
  if (kind === 'report' && type !== 'application/pdf') throw new Refusal(400, 'O laudo precisa ser um PDF.', 'invalid');
  if (kind === 'image' && (!type || type === 'application/pdf')) throw new Refusal(400, 'As imagens precisam ser JPG, PNG ou WebP.', 'invalid');
  // Barreira simples, que não substitui o antivírus: laudo não precisa executar nada nem carregar outros arquivos.
  if (kind === 'report' && /\/(JavaScript|Launch|EmbeddedFile)\b/.test(text(bytes))) {
    throw new Refusal(400, 'Este PDF tem conteúdo ativo. Gere o laudo de novo como PDF simples.', 'invalid');
  }
  if (!(await scan(bytes))) throw new Refusal(400, 'O arquivo foi recusado pela verificação de segurança.', 'invalid');
  return { bytes, type: type!, checksum: new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)) };
}

/** Balde privado do Supabase Storage. A chave secreta fica só na API. */
export function supabaseFiles(url: string, secretKey: string, bucket: string, fetcher: typeof fetch = fetch): FileStore {
  const address = (key: string) => new URL(`/storage/v1/object/${bucket}/${key}`, url);
  const headers = { apikey: secretKey, authorization: `Bearer ${secretKey}` };
  return {
    async put(key, bytes, type) {
      const response = await fetcher(address(key), { method: 'POST', headers: { ...headers, 'content-type': type, 'x-upsert': 'false' }, body: bytes });
      if (!response.ok) throw new Error('Arquivo não guardado');
    },
    async get(key) {
      const response = await fetcher(address(key), { headers });
      return response.ok ? response.body : null;
    },
    async remove(keys) {
      for (let start = 0; start < keys.length; start += 500) {
        const response = await fetcher(new URL(`/storage/v1/object/${bucket}`, url), {
          method: 'DELETE', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: keys.slice(start, start + 500) }),
        });
        if (!response.ok) throw new Error('Arquivos não apagados');
      }
    },
  };
}
