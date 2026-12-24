/** Senha do tutor: 6 números. */
export const isPin = (value: unknown): value is string => typeof value === 'string' && /^\d{6}$/.test(value);

/** Senhas que qualquer um tentaria primeiro, inclusive quem conhece o WhatsApp e o CPF da pessoa. */
export function easyPin(pin: string, phone: string, cpf: string): boolean {
  const digits = [...pin].map(Number);
  const step = digits[1]! - digits[0]!;
  const line = Math.abs(step) <= 1 && digits.every((digit, index) => index === 0 || digit - digits[index - 1]! === step);
  return line || pin.slice(0, 3) === pin.slice(3) || /^(\d\d)\1\1$/.test(pin) || phone.includes(pin) || cpf.includes(pin);
}
