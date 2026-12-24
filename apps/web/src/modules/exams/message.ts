/** Sem número, o WhatsApp pergunta para quem enviar. */
export const whatsappLink = (phone: string | null | undefined, message = '') => `https://wa.me/${phone ? `55${phone}` : ''}${message && `?text=${encodeURIComponent(message)}`}`;
