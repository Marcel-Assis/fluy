import { expect, test } from 'vitest';
import { findViolations } from './check-boundaries.mjs';

const exams = 'apps/api/src/modules/exams/routes.ts';

test('módulo usa o núcleo e os contratos', () => {
  expect(findViolations(exams, "import { json } from '../../core/http.ts';\nimport { urgency } from '@fluy/contracts/exams';\nimport './due.ts';")).toEqual([]);
});

test('reprova módulo para módulo, núcleo para módulo e uma aplicação para outra', () => {
  expect(findViolations(exams, "import { slot } from '../agenda/slots.ts';")).toHaveLength(1);
  expect(findViolations(exams, "const x = await import('../agenda/slots.ts');")).toHaveLength(1);
  expect(findViolations(exams, "export * from '../agenda/slots.ts';")).toHaveLength(1);
  expect(findViolations('apps/api/src/core/files.ts', "import type { Exam } from '../modules/exams/types.ts';")).toHaveLength(1);
  expect(findViolations('apps/web/src/portal/Page.tsx', "import { env } from '../../../api/src/index.ts';")).toHaveLength(1);
  expect(findViolations('apps/web/src/portal/Page.tsx', "import worker from '@fluy/api';")).toHaveLength(1);
});
