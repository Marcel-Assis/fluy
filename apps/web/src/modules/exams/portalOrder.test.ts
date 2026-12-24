import type { PortalExam } from '@fluy/contracts/api';
import { expect, test } from 'vitest';
import { inOrder, onlyReport } from './portalOrder.ts';

const exam = (id: string, more: Partial<PortalExam>) => ({ id, stage: 'processing', due_on: null, scheduled_on: null, report_id: null, report_pending: false, published_at: null, ...more }) as PortalExam;

test('o tutor vê primeiro o resultado novo, depois o que está em andamento e por fim o que já viu', () => {
  const seen = exam('visto', { report_id: 'a', opened: true, published_at: '2026-12-20' });
  const fresh = exam('novo', { report_id: 'b', opened: false, published_at: '2026-12-10' });
  const later = exam('depois', { due_on: '2026-12-30' }), sooner = exam('antes', { due_on: '2026-12-27' }), scheduled = exam('sem data', {});
  expect(inOrder([seen, scheduled, later, fresh, sooner]).map((item) => item.id)).toEqual(['novo', 'antes', 'depois', 'sem data', 'visto']);
});

test('abre direto da lista só o laudo que não tem recado, imagem, correção nem parte pendente', () => {
  const report = exam('laudo', { report_id: 'a', has_report: true, image_ids: [], message: null });
  expect(onlyReport(report)).toBe(true);
  for (const more of [{ message: 'Volte em 10 dias' }, { image_ids: ['i'] }, { revised: true }, { report_pending: true }, { has_report: false }, { report_id: null }]) expect(onlyReport({ ...report, ...more })).toBe(false);
});
