/** Celular brasileiro. Guardado sempre como DDD + 9 dígitos, sem +55 nem pontuação. */
export function normalizePhone(value: string): string | null {
  if (!/^[\d\s()+.-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  const local = digits.length === 13 && digits.startsWith('55') ? digits.slice(2) : digits;
  return /^[1-9]{2}9\d{8}$/.test(local) ? local : null;
}

/** Número de atendimento da clínica: celular ou fixo, porque o WhatsApp Business aceita os dois. */
export function normalizeContactPhone(value: string): string | null {
  const mobile = normalizePhone(value);
  if (mobile || !/^[\d\s()+.-]+$/.test(value)) return mobile;
  const digits = value.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('55') ? digits.slice(2) : digits;
  return /^[1-9]{2}[2-5]\d{7}$/.test(local) ? local : null;
}

export function formatPhone(phone: string): string {
  return phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
}

/** Pontuação enquanto a pessoa digita. O que passa de um telefone fica sem pontos, para o erro aparecer. */
export function formatTyping(value: string): string {
  const all = value.replace(/\D/g, '');
  const digits = all.length > 11 && all.startsWith('55') ? all.slice(2) : all;
  if (!digits || digits.length > 11) return digits;
  if (digits.length < 3) return `(${digits}`;
  const middle = digits[2] === '9' ? 7 : 6;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, middle)}${digits.length > middle ? `-${digits.slice(middle)}` : ''}`;
}
