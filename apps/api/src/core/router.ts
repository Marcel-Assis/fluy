import { fail } from './http.ts';

export interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  handle: (request: Request) => Response | Promise<Response>;
}

export async function dispatch(routes: readonly Route[], request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const matching = routes.filter((route) => route.path === pathname);
  if (!matching.length) return fail(404, 'Endereço não encontrado.');
  const route = matching.find((candidate) => candidate.method === request.method);
  if (!route) {
    const response = fail(405, 'Operação não permitida.');
    response.headers.set('allow', matching.map((candidate) => candidate.method).join(', '));
    return response;
  }
  try {
    return await route.handle(request);
  } catch (error) {
    // Só o tipo do erro: a mensagem pode conter dado pessoal.
    console.error('Falha na rota', route.method, route.path, error instanceof Error ? error.name : 'desconhecida');
    return fail(500, 'Não foi possível concluir. Tente de novo.');
  }
}
