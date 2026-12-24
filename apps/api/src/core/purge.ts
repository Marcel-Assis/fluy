import { transaction } from './database.ts';
import type { Services } from './services.ts';

/** Apaga sessões, registros de acesso e outros dados técnicos que passaram do prazo. Ver docs/exames/lgpd.md. */
export const purgeExpired = (services: Services) => transaction(services, (db) => db.query('select core.purge_expired()'));
