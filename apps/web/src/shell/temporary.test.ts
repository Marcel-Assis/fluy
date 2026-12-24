import { minimumPassword } from '@fluy/contracts/permissions';
import { expect, test } from 'vitest';
import { temporaryPassword } from './temporary.ts';

test('senha provisória serve na regra de senha e não se repete', () => {
  const made = Array.from({ length: 200 }, temporaryPassword);
  for (const password of made) expect(password).toMatch(/^[a-z]{4}-[a-z]{4}-\d{4}$/);
  expect(made[0]!.length).toBeGreaterThanOrEqual(minimumPassword);
  expect(new Set(made).size).toBe(200);
});
