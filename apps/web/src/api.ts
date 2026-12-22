import type { ErrorCode } from '@fluy/contracts/api';

export class ApiError extends Error {
  constructor(message: string, readonly code?: ErrorCode) {
    super(message);
  }
}

export async function api<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, organization?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...(body && { 'content-type': 'application/json' }), ...(organization && { 'x-fluy-organization': organization }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Sem conexão. Confira a internet e tente de novo.');
  }
  const data = await response.json().catch(() => ({})) as T & { error?: string; code?: ErrorCode };
  if (!response.ok) throw new ApiError(data.error ?? 'Não foi possível concluir. Tente de novo.', data.code);
  return data;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Não foi possível concluir. Tente de novo.');
