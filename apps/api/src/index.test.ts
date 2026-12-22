import { afterEach, expect, test, vi } from 'vitest';
import { dispatch } from './core/router.ts';
import type { Services } from './core/services.ts';
import worker from './index.ts';

const env = { ASSETS: { fetch: async () => new Response('<html></html>') } };
const call = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://fluy.test${path}`, init), env);
afterEach(() => vi.restoreAllMocks());

test('responde saúde da API e protege todas as respostas', async () => {
  const health = await call('/api/health');
  expect(await health.json()).toEqual({ status: 'ok' });
  expect(health.headers.get('cache-control')).toBe('no-store');
  for (const response of [health, await call('/'), await call('/api/nada')]) {
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
  }
});

test('rota desconhecida não cai na página do site', async () => {
  expect((await call('/api/nada')).status).toBe(404);
  const wrongMethod = await call('/api/health', { method: 'POST' });
  expect(wrongMethod.status).toBe(405);
  expect(wrongMethod.headers.get('allow')).toBe('GET');
});

test('falha interna não expõe a mensagem do erro', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const route = { method: 'GET', path: '/api/x', handle: () => { throw new Error('celular 11955550101'); } } as const;
  const response = await dispatch([route], new Request('https://fluy.test/api/x'), {} as Services);
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('11955550101');
  expect(JSON.stringify(log.mock.calls)).not.toContain('11955550101');
});

test('sem configuração, o login responde indisponível; outro site é recusado', async () => {
  const init = { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://fluy.test' } };
  expect((await call('/api/session', init)).status).toBe(503);
  expect((await call('/api/session', { ...init, headers: { ...init.headers, origin: 'https://outro.test' } })).status).toBe(403);
});
