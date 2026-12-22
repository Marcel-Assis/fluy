/** Mensagem para o tutor. Não cita pet nem exame, para o caso de o celular ter sido digitado errado. */
export const tutorMessage = (organization: string, link: string, ready: boolean, entry?: { address: string; code: string }) =>
  `Olá! Aqui é da ${organization}. ${ready ? 'Um resultado ficou pronto' : 'Você já pode acompanhar o andamento'} neste link: ${link}\n\n${entry ? `Se perder o link, entre em ${entry.address} com este WhatsApp e o código ${entry.code}. O código é sempre o mesmo.\n\n` : ''}Quem tem ${entry ? 'o link ou o código' : 'este link'} vê os exames, então compartilhe só com quem cuida do pet com você.`;

export const whatsappLink = (phone: string, message = '') => `https://wa.me/55${phone}${message && `?text=${encodeURIComponent(message)}`}`;
