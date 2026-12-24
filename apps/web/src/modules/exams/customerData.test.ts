import { expect, test } from 'vitest';
import { customerDataText } from './customerData.ts';

test('a cópia dos dados é legível e diz quando não há registro', () => {
  const text = customerDataText({
    organization: 'Clínica Exemplo', exportedAt: '2026-12-24T13:00:00Z', name: null, phone: '11955550101', document: '***.***.***-25', createdAt: '2026-12-20T13:00:00Z', pets: ['Thor'],
    exams: [{ pet: 'Thor', type: 'Radiografia', unit: 'Centro', stage: 'published', responsible: 'Dra. Exemplo', performedOn: '2026-12-20', dueOn: '2026-12-21', publishedAt: '2026-12-21T13:00:00Z', message: null, hasReport: true, images: 1 }],
    contacts: [], entries: [],
  });
  expect(text).toContain('CPF: ***.***.***-25');
  expect(text).toContain('Thor, Radiografia, Centro: resultado pronto; responsável: Dra. Exemplo; feito em 20/12/2026; previsto para 21/12/2026');
  expect(text).toContain('arquivos: laudo e 1 imagem');
  expect(text).toContain('Entradas na página de exames\nNenhum registro.');
});
