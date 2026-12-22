/** Cores das telas a partir da cor da empresa, sempre com contraste legível. */
export interface BrandTheme {
  brand: string;
  /** Texto sobre a cor da empresa. */
  onBrand: string;
  /** Cor da empresa escurecida até servir para texto e botões sobre branco. */
  strong: string;
  soft: string;
}

export const defaultBrand = '#2340e8';
const ink = '#101a4a';

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const toHex = (values: number[]) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (hex: string, target: number, amount: number) => toHex(channels(hex).map((v) => v + (target - v) * amount));

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function brandTheme(color: string | null): BrandTheme {
  const brand = color && /^#[0-9a-f]{6}$/.test(color) ? color : defaultBrand;
  const soft = mix(brand, 255, 0.86);
  let strong = brand;
  // Contra o fundo claro da própria marca, que é mais exigente que o branco.
  for (let step = 1; contrast(strong, soft) < 4.5 && step <= 20; step++) strong = mix(brand, 0, step * 0.05);
  return { brand, onBrand: contrast('#ffffff', brand) >= 4.5 ? '#ffffff' : ink, strong, soft };
}
