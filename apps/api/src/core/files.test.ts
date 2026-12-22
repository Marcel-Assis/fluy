import { expect, test } from 'vitest';
import { receiveFile } from './files.ts';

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
