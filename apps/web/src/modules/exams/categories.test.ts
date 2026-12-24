import { expect, test } from 'vitest';
import { searchTypes } from './categories.ts';

const types = [
  { name: 'Ecocardiograma', also: 'eco, ultrassom do coração' }, { name: 'Radiografia', also: 'raio x, raio-x, rx' },
  { name: 'Ultrassom abdominal', also: 'ultrassom, usg' }, { name: 'Fezes', also: 'exame de fezes, vermes' },
];
const names = (term: string) => searchTypes(types, term).map((type) => type.name);

test('acha o exame pelo nome, sem acento, e pelos outros nomes', () => {
  expect(names('RÁIO X')).toEqual(['Radiografia']);
  expect(names('rx')).toEqual(['Radiografia']);
  expect(names('ultrassom')).toEqual(['Ultrassom abdominal', 'Ecocardiograma']);
  expect(names('verme')).toEqual(['Fezes']);
  expect(names('  ')).toEqual([]);
  expect(names('zebra')).toEqual([]);
});
