import type { Services } from './services.ts';
import { fail, Refusal } from './http.ts';

export interface Route {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  handle: (request: Request, services: Services) => Response | Promise<Response>;
}

export async function dispatch(routes: readonly Route[], request: Request, services: Services): Promise<Response> {
  const { pathname, origin } = new URL(request.url);
  const matching = routes.filter((route) => route.path === pathname);
  if (!matching.length) return fail(404, 'Endereço não encontrado.');
  const route = matching.find((candidate) => candidate.method === request.method);
  if (!route) {
    const response = fail(405, 'Operação não permitida.');
    response.headers.set('allow', matching.map((candidate) => candidate.method).join(', '));
    return response;
  }
  // Outro site não pode agir em nome de quem está com a sessão aberta.
  if (route.method !== 'GET' && request.headers.get('origin') !== origin) return fail(403, 'Origem não permitida.', 'denied');
  try {
    return await route.handle(request, services);
  } catch (error) {
    if (error instanceof Refusal) return fail(error.status, error.message, error.code);
    // Só o tipo do erro: a mensagem pode conter dado pessoal.
    console.error('Falha na rota', route.method, route.path, error instanceof Error ? error.name : 'desconhecida');
    return fail(500, 'Não foi possível concluir. Tente de novo.');
  }
}
