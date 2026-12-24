/** Código ou link dentro do que a pessoa colou. Nulo quando não há nenhum dos dois. */
export function readPasted(text: string): { code: string } | { link: string } | null {
  const code = /código\s*:?\s*(\d{6})(?!\d)/i.exec(text)?.[1];
  if (code) return { code };
  // O link vem antes dos números soltos, porque ele pode ter seis números seguidos.
  const link = /\/ver#([\w-]{43})(?![\w-])/.exec(text)?.[1];
  if (link) return { link };
  const loose = /(?<!\d)(\d{3})[\s-]?(\d{3})(?!\d)/.exec(text);
  return loose ? { code: `${loose[1]}${loose[2]}` } : null;
}
