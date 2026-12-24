import { Copy, CopyCheck, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Dialog } from '../Dialog.tsx';
import { whatsappLink } from '../modules/exams/message.ts';

export interface Access { name: string; login: string; password: string; phone: string | null; isNew: boolean }

/** Usuário e senha provisória para entregar à pessoa. A senha só aparece aqui, uma vez. */
export function AccessCard({ access, organization, onClose }: { access: Access; organization: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const message = `Olá, ${access.name}! ${access.isNew ? `Você entrou na equipe da ${organization} no Fluy.` : 'Sua senha do Fluy foi trocada.'}\n\nEndereço: ${location.origin}\nUsuário: ${access.login}\nSenha provisória: ${access.password}\n\nAo entrar, você cria a sua própria senha.`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar. Selecione o texto da mensagem.');
    }
  }
  return (
    <Dialog title={access.isNew ? 'Acesso criado' : 'Senha trocada'} dismiss="Fechar" onClose={onClose}>
      <p>Entregue só para {access.name}. A senha não aparece de novo depois que você fechar.</p>
      <p className="message">{message}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <a className="button primary" href={whatsappLink(access.phone, message)} target="_blank" rel="noreferrer"><MessageCircle />{access.phone ? `Enviar para ${access.name}` : 'Abrir no WhatsApp'}</a>
      <button type="button" className="secondary" onClick={copy}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
      <p className="hint">Se a pessoa perder a senha, troque de novo em Equipe, no cadastro dela.</p>
    </Dialog>
  );
}
