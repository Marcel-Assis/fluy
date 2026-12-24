export const portalPath = '/ver';
/** Destino do e-mail de senha esquecida: /senha#recovery:código. */
export const passwordPath = '/senha';

/** O código fica depois do #: o navegador não o envia ao servidor nem a outros sites. */
export const portalLink = (origin: string, code: string) => `${origin}${portalPath}#${code}`;
