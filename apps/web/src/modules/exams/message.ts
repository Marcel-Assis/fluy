export const whatsappLink = (phone: string, message = '') => `https://wa.me/55${phone}${message && `?text=${encodeURIComponent(message)}`}`;
