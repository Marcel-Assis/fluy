/** Preferências guardadas no aparelho. Nunca dados de tutor, pet ou exame. O navegador pode recusar; aí nada é lembrado. */
export function remember(key: string, value: string): void {
  try { localStorage.setItem(`fluy.${key}`, value); } catch { /* segue sem lembrar */ }
}
export function remembered(key: string): string | null {
  try { return localStorage.getItem(`fluy.${key}`); } catch { return null; }
}
export function forget(key: string): void {
  try { localStorage.removeItem(`fluy.${key}`); } catch { /* nada guardado */ }
}

/** O cartaz do balcão já foi impresso por este aparelho. */
export const posterKey = (organizationId: string) => `poster.${organizationId}`;
