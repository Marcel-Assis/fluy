export const portalPath = '/ver';
/** Destino dos e-mails de convite e de senha esquecida: /senha#invite:código ou /senha#recovery:código. */
export const passwordPath = '/senha';

/** O código fica depois do #: o navegador não o envia ao servidor nem a outros sites. */
export const portalLink = (origin: string, code: string) => `${origin}${portalPath}#${code}`;
