import { administrationRoutes } from './core/administration.ts';
import { json, secure } from './core/http.ts';
import { portalRoutes } from './core/portal.ts';
import { dispatch, type Route } from './core/router.ts';
import type { Services } from './core/services.ts';
import { sessionRoutes } from './core/session.ts';
import { receptionRoutes } from './modules/exams/reception.ts';
import { examRoutes } from './modules/exams/routes.ts';

const routes: readonly Route[] = [
  { method: 'GET', path: '/api/health', handle: () => json({ status: 'ok' }) },
  ...sessionRoutes,
  ...portalRoutes,
  ...administrationRoutes,
  ...examRoutes,
  ...receptionRoutes,
];

export async function handle(request: Request, services: Services, assets: (request: Request) => Promise<Response>): Promise<Response> {
  const isApi = new URL(request.url).pathname.startsWith('/api/');
  return secure(await (isApi ? dispatch(routes, request, services) : assets(request)));
}
