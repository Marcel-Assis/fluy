import type { ErrorCode } from '@fluy/contracts/api';

export class ApiError extends Error {
  constructor(message: string, readonly code?: ErrorCode, readonly details?: unknown) {
    super(message);
  }
}

async function send(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, organization?: string): Promise<Response> {
  const file = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...(body && !file && { 'content-type': 'application/json' }), ...(organization && { 'x-fluy-organization': organization }) },
      body: file ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Sem conexão. Confira a internet e tente de novo.');
  }
  if (response.ok) return response;
  const { error, code, details } = await response.json().catch(() => ({})) as { error?: string; code?: ErrorCode; details?: unknown };
  throw new ApiError(error ?? 'Não foi possível concluir. Tente de novo.', code, details);
}

/** O corpo vai como JSON, ou como está quando é um arquivo. */
export async function api<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, organization?: string): Promise<T> {
  return await (await send(method, path, body, organization)).json() as T;
}
export const download = async (path: string, organization?: string) => (await send('GET', path, undefined, organization)).blob();

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Não foi possível concluir. Tente de novo.');
