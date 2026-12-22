import type { AuthClient } from './auth.ts';

export interface Queryable {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export interface Connection extends Queryable { end(): Promise<void> }

/** O que cada rota recebe de fora; os testes trocam por versões locais. */
export interface Services {
  auth: AuthClient;
  connect(): Promise<Connection>;
  /** Falso quando a origem passou do limite de tentativas de entrada. */
  allowLogin(key: string): Promise<boolean>;
}
