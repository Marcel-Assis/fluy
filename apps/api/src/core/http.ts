import type { ErrorCode } from '@fluy/contracts/api';

const securityHeaders: Record<string, string> = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
  'strict-transport-security': 'max-age=31536000',
};

export function secure(response: Response): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(securityHeaders)) secured.headers.set(name, value);
  return secured;
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export function fail(status: number, message: string, code?: ErrorCode): Response {
  return json({ error: message, code }, status);
}

/** Recusa prevista: a mensagem é segura para mostrar na tela. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: ErrorCode | undefined;

  constructor(status: number, message: string, code?: ErrorCode) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(;|$)/i.test(request.headers.get('content-type') ?? '')) throw new Refusal(415, 'Formato não aceito.');
  const text = await request.text();
  if (text.length > 16_384) throw new Refusal(413, 'Dados grandes demais.');
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* cai na recusa abaixo */ }
  throw new Refusal(400, 'Dados inválidos.', 'invalid');
}
