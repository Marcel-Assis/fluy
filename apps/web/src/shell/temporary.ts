/** Senha provisória fácil de ditar e digitar, como "mako-reti-4827". */
export function temporaryPassword(): string {
  const consonants = 'bcdfgjkmnprstvz', vowels = 'aeiou';
  // Sorteio sem preferência por nenhum valor: descarta a sobra da divisão.
  const pick = (size: number) => {
    const limit = 256 - (256 % size), byte = new Uint8Array(1);
    do crypto.getRandomValues(byte); while (byte[0]! >= limit);
    return byte[0]! % size;
  };
  const syllable = () => consonants[pick(consonants.length)]! + vowels[pick(vowels.length)]!;
  return `${syllable()}${syllable()}-${syllable()}${syllable()}-${pick(10)}${pick(10)}${pick(10)}${pick(10)}`;
}
