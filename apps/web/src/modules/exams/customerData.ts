import type { CustomerData } from '@fluy/contracts/api';
import { formatPhone } from '@fluy/contracts/phone';

const day = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
const moment = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const stages = { requested: 'ainda não feito', processing: 'em andamento', published: 'resultado pronto', cancelled: 'cancelado' };

/** Cópia dos dados em texto simples, que abre em qualquer aparelho. */
export function customerDataText(data: CustomerData): string {
  const section = (title: string, lines: string[]) => `${title}\n${lines.length ? lines.map((line) => `- ${line}`).join('\n') : 'Nenhum registro.'}`;
  return [
    `Dados guardados por ${data.organization}\nCópia feita em ${moment(data.exportedAt)}`,
    section('Cadastro', [
      `Nome: ${data.name ?? 'não informado'}`, `WhatsApp: ${formatPhone(data.phone)}`, `CPF: ${data.document ?? 'não informado'}`,
      `Pets: ${data.pets.join(', ') || 'nenhum'}`, `Cadastro feito em ${moment(data.createdAt)}`,
    ]),
    section('Exames', data.exams.map((exam) => [
      `${exam.pet}, ${exam.type}, ${exam.unit}: ${stages[exam.stage]}`, `responsável: ${exam.responsible}`,
      exam.performedOn && `feito em ${day(exam.performedOn)}`, exam.dueOn && `previsto para ${day(exam.dueOn)}`,
      exam.publishedAt && `enviado em ${moment(exam.publishedAt)}`,
      exam.publishedAt && `arquivos: ${[exam.hasReport && 'laudo', exam.images && `${exam.images} ${exam.images === 1 ? 'imagem' : 'imagens'}`].filter(Boolean).join(' e ')}`,
      exam.message && `recado: ${exam.message}`,
    ].filter(Boolean).join('; '))),
    section('Conversas anotadas pela clínica', data.contacts.map(({ at, note }) => `${moment(at)}${note ? `: ${note}` : ''}`)),
    section('Entradas na página de exames', data.entries.map(moment)),
    'O CPF aparece incompleto por segurança. Os laudos e as imagens podem ser baixados na página de exames ou pedidos à clínica.',
  ].join('\n\n');
}
