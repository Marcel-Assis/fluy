import { expect, test } from 'vitest';
import { brandTheme, contrast, defaultBrand } from './brand.ts';

test('qualquer cor de empresa gera texto e botões legíveis', () => {
  for (const color of ['#2340e8', '#ffe600', '#ffffff', '#000000', '#7ac943', '#f7931e', '#00a99d', '#808080']) {
    const theme = brandTheme(color);
    expect(contrast(theme.strong, '#ffffff'), color).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.strong, theme.soft), color).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.onBrand, theme.brand), color).toBeGreaterThanOrEqual(3);
  }
});

test('cor ausente ou inválida usa a do Fluy', () => {
  for (const color of [null, 'red', '#fff', 'url(x)']) expect(brandTheme(color).brand).toBe(defaultBrand);
});
