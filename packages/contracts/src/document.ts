/** CPF com 11 números e dígitos verificadores certos, ou nulo. */
export function normalizeCpf(value: string): string | null {
  if (!/^[\d\s.-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  // Números repetidos passam na conta, mas não são CPF de ninguém.
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return null;
  const check = (length: number) => {
    let sum = 0;
    for (let index = 0; index < length; index++) sum += Number(digits[index]) * (length + 1 - index);
    return ((sum * 10) % 11) % 10;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]) ? digits : null;
}

/** Pontuação do CPF, também enquanto a pessoa digita. */
export function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  return digits.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2');
}
