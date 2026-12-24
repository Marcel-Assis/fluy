import { expect, test } from 'vitest';
import { searchTypes } from './categories.ts';

const types = [
  { name: 'Ecocardiograma', also: 'eco, ultrassom do coração' }, { name: 'Radiografia', also: 'raio x, raio-x, rx' },
  { name: 'Ultrassom abdominal', also: 'ultrassom, usg' }, { name: 'Fezes', also: 'exame de fezes, vermes' },
  { name: 'Hemogasometria', also: 'gasometria' }, { name: 'Hemograma', also: 'exame de sangue' },
].map((type) => ({ ...type, uses: 0 }));
const names = (term: string) => searchTypes(types, term).map((type) => type.name);

test('acha o exame pelo nome, sem acento, e pelos outros nomes', () => {
  expect(names('RÁIO X')).toEqual(['Radiografia']);
  expect(names('rx')).toEqual(['Radiografia']);
  expect(names('ultrassom')).toEqual(['Ultrassom abdominal', 'Ecocardiograma']);
  expect(names('verme')).toEqual(['Fezes']);
  expect(names('hemog')).toEqual(['Hemograma', 'Hemogasometria']);
  expect(searchTypes(types.map((type) => ({ ...type, uses: type.name === 'Hemogasometria' ? 3 : 0 })), 'hemog')[0]!.name).toBe('Hemogasometria');
  expect(names('  ')).toEqual([]);
  expect(names('zebra')).toEqual([]);
});
