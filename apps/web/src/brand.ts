import { brandTheme } from '@fluy/contracts/brand';

export function applyBrand(color: string | null) {
  const theme = brandTheme(color);
  const { style } = document.documentElement;
  style.setProperty('--brand', theme.brand);
  style.setProperty('--on-brand', theme.onBrand);
  style.setProperty('--strong', theme.strong);
  style.setProperty('--soft', theme.soft);
}
