/** Mensagem para o tutor. Não cita pet nem exame, para o caso de o celular ter sido digitado errado. */
export const tutorMessage = (organization: string, link: string, ready: boolean) =>
  `Olá! Aqui é da ${organization}. ${ready ? 'Um resultado ficou pronto' : 'Você já pode acompanhar o andamento'} neste link: ${link}\n\nQuem tem este link vê os exames, então compartilhe só com quem cuida do pet com você.`;

export const whatsappLink = (phone: string, message = '') => `https://wa.me/55${phone}${message && `?text=${encodeURIComponent(message)}`}`;
