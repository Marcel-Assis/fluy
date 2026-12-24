import type { PortalExam } from '@fluy/contracts/api';
import { expect, test } from 'vitest';
import { inOrder } from './portalOrder.ts';

const exam = (id: string, more: Partial<PortalExam>) => ({ id, stage: 'processing', due_on: null, scheduled_on: null, report_id: null, report_pending: false, published_at: null, ...more }) as PortalExam;

test('o tutor vê primeiro o resultado novo, depois o que está em andamento e por fim o que já viu', () => {
  const seen = exam('visto', { report_id: 'a', opened: true, published_at: '2026-12-20' });
  const fresh = exam('novo', { report_id: 'b', opened: false, published_at: '2026-12-10' });
  const later = exam('depois', { due_on: '2026-12-30' }), sooner = exam('antes', { due_on: '2026-12-27' }), scheduled = exam('sem data', {});
  expect(inOrder([seen, scheduled, later, fresh, sooner]).map((item) => item.id)).toEqual(['novo', 'antes', 'depois', 'sem data', 'visto']);
});
