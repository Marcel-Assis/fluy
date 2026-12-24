import { expect, test } from 'vitest';
import { receiveFile, supabaseFiles } from './files.ts';

const pdf = '%PDF-1.7\nconteudo\n%%EOF\n';
const png = '\x89PNG\r\n\x1a\nresto';
const send = (body: string, kind: 'report' | 'image', clean = true) =>
  receiveFile(new Request('https://fluy.test/', { method: 'POST', body: Uint8Array.from(body, (c) => c.charCodeAt(0)) }), async () => clean, kind);

test('reconhece o arquivo pelo conteúdo', async () => {
  expect((await send(pdf, 'report')).type).toBe('application/pdf');
  expect((await send(png, 'image')).type).toBe('image/png');
  expect((await send('RIFF1234WEBPresto', 'image')).type).toBe('image/webp');
});

test('recusa tipo trocado, PDF incompleto, conteúdo ativo, arquivo vazio ou reprovado', async () => {
  for (const [body, kind] of [[png, 'report'], [pdf, 'image'], ['%PDF-1.7 cortado', 'report'], ['<svg onload="x">', 'image'], ['', 'report'],
    ['%PDF-1.7 /S /JavaScript /JS (x) %%EOF', 'report']] as const) {
    await expect(send(body, kind), body).rejects.toMatchObject({ status: 400 });
  }
  await expect(send(pdf, 'report', false)).rejects.toMatchObject({ status: 400 });
});

test('interrompe arquivo acima do limite, mesmo sem tamanho informado', async () => {
  const body = new ReadableStream({ pull: (controller) => controller.enqueue(new Uint8Array(4 * 1024 * 1024)) });
  const request = new Request('https://fluy.test/', { method: 'POST', body, duplex: 'half' } as RequestInit);
  await expect(receiveFile(request, async () => true, 'image')).rejects.toMatchObject({ status: 413 });
});

test('apaga os arquivos em grupos e falha se o armazenamento recusar', async () => {
  const calls: { method: string | undefined; url: string; prefixes: string[] }[] = [];
  const files = (status: number) => supabaseFiles('https://banco.test', 'chave', 'exams', async (url, init) => {
    calls.push({ method: init?.method, url: String(url), prefixes: JSON.parse(String(init?.body)).prefixes });
    return new Response('[]', { status });
  });
  await files(200).remove([]);
  expect(calls).toEqual([]);
  await files(200).remove(Array.from({ length: 501 }, (_, index) => `arquivo-${index}`));
  expect(calls.map(({ method, url, prefixes }) => [method, url, prefixes.length])).toEqual([['DELETE', 'https://banco.test/storage/v1/object/exams', 500], ['DELETE', 'https://banco.test/storage/v1/object/exams', 1]]);
  await expect(files(500).remove(['a'])).rejects.toThrow('não apagados');
});
