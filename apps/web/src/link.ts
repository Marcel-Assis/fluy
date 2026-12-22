export const portalPath = '/ver';

/** O código fica depois do #: o navegador não o envia ao servidor nem a outros sites. */
export const portalLink = (origin: string, code: string) => `${origin}${portalPath}#${code}`;
