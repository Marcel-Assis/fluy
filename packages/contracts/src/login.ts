/** Final interno das contas sem e-mail. `.invalid` é reservado: nenhuma mensagem chega a um endereço destes. */
export const usernameDomain = '@equipe.fluy.invalid';
const username = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** O que a pessoa digita para entrar, usuário ou e-mail, no formato do servidor de login. Nulo se não serve. */
export function loginEmail(typed: string): string | null {
  const login = typed.trim().toLowerCase();
  if (username.test(login)) return login + usernameDomain;
  return email.test(login) && login.length <= 254 && !login.endsWith(usernameDomain) ? login : null;
}
/** Conta com usuário, que não recebe e-mail. */
export const isUsername = (address: string) => address.endsWith(usernameDomain);
/** Como a pessoa conhece o próprio acesso. */
export const loginOf = (address: string) => (isUsername(address) ? address.slice(0, -usernameDomain.length) : address);

/** Usuário sugerido: primeiro e último nome, sem título nem acento. */
export function suggestLogin(name: string): string {
  const words = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/)
    .filter((word) => word && !['dr', 'dra', 'sr', 'sra'].includes(word));
  const login = [...new Set([words[0], words.at(-1)])].filter(Boolean).join('.').slice(0, 30).replace(/\.$/, '');
  return username.test(login) ? login : '';
}
