import { Copy, CopyCheck, MessageCircle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { passwordPath } from '../link.ts';

export interface Access { kind: 'invite' | 'recovery'; name: string; code: string }

/** Link para a pessoa criar a senha. Quem administra envia por onde preferir. */
export function AccessLink({ access, organization, onClose }: { access: Access; organization: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  const link = `${location.origin}${passwordPath}#${access.kind}:${access.code}`;
  const message = `Olá, ${access.name}! ${access.kind === 'invite' ? `Você entrou na equipe da ${organization} no Fluy. Crie sua senha neste link` : 'Crie sua nova senha do Fluy neste link'}: ${link}\n\nEle é só seu, funciona uma vez e vence em pouco tempo.`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar. Selecione o texto da mensagem.');
    }
  }
  return (
    <dialog ref={dialog} className="register" aria-labelledby="access-title" onClose={onClose}>
      <div className="content">
        <button type="button" className="link" onClick={() => dialog.current?.close()}><X />Fechar</button>
        <h1 id="access-title">{access.kind === 'invite' ? 'Envie o convite' : 'Envie o link da nova senha'}</h1>
        <p>Mande só para {access.name}. Quem abrir este link cria a senha da conta.</p>
        <p className="message">{message}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <a className="button primary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle />Abrir no WhatsApp</a>
        <button type="button" className="secondary" onClick={copy}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
        <p className="hint">Se vencer, gere outro em Equipe, no cadastro da pessoa.</p>
      </div>
    </dialog>
  );
}
