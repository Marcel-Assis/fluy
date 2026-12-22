import { json, secure } from './core/http.ts';
import { dispatch, type Route } from './core/router.ts';
import { examRoutes } from './modules/exams/routes.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const routes: readonly Route[] = [
  { method: 'GET', path: '/api/health', handle: () => json({ status: 'ok' }) },
  ...examRoutes,
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const isApi = new URL(request.url).pathname.startsWith('/api/');
    return secure(await (isApi ? dispatch(routes, request) : env.ASSETS.fetch(request)));
  },
};
