import { administrationRoutes } from './core/administration.ts';
import { backupStatus } from './core/backup.ts';
import { transaction } from './core/database.ts';
import { json, secure } from './core/http.ts';
import { portalRoutes } from './core/portal.ts';
import { dispatch, type Route } from './core/router.ts';
import type { Services } from './core/services.ts';
import { sessionRoutes } from './core/session.ts';
import { receptionRoutes } from './modules/exams/reception.ts';
import { examRoutes } from './modules/exams/routes.ts';

const routes: readonly Route[] = [
  { method: 'GET', path: '/api/health', handle: () => json({ status: 'ok' }) },
  // Consultado pelo alerta em .github/workflows/vigia.yml, sem login: só diz se o banco responde e se a cópia de segurança está em dia.
  { method: 'GET', path: '/api/health/backup', handle: async (_request, services) => {
    const { late } = await transaction(services, backupStatus);
    return json({ status: late ? 'late' : 'ok' }, late ? 503 : 200);
  } },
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
