import { Copy, CopyCheck, Printer } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import { portalPath } from '../link.ts';
import { posterKey, remember } from '../remember.ts';

/** Endereço e QR code para a clínica deixar no balcão. O tutor entra sozinho: WhatsApp e CPF no primeiro acesso, depois a senha que ele criou. */
export function TutorAddress({ organization, organizationId, focus }: { organization: string; organizationId: string; focus: boolean }) {
  const section = useRef<HTMLElement>(null);
  // Quem vem de “Primeiros passos” cai direto no cartaz, que fica no fim da tela.
  useEffect(() => { if (focus) section.current?.scrollIntoView({ block: 'start' }); }, [focus]);
  const [copied, setCopied] = useState(false);
  const address = `${location.origin}${portalPath}`;
  const { size, path } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(address);
    code.make();
    const count = code.getModuleCount();
    let squares = '';
    for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) if (code.isDark(row, column)) squares += `M${column + 4} ${row + 4}h1v1h-1z`;
    // Quatro módulos de borda branca, que os leitores precisam.
    return { size: count + 8, path: squares };
  }, [address]);
  return (
    <section ref={section} className="counter">
      <h2>Para o balcão da clínica</h2>
      <p className="hint">Imprima e deixe à vista. O tutor entra sozinho e acompanha os exames, sem a equipe enviar mensagem.</p>
      <div className="counter-card">
        <p>{organization}</p>
        <strong>Acompanhe os exames do seu pet</strong>
        <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code para ${address}`} shapeRendering="crispEdges"><path d={path} /></svg>
        <p>{location.host}{portalPath}</p>
        <p>No primeiro acesso, use o seu WhatsApp e o seu CPF. Depois, a senha que você criar.</p>
      </div>
      <div className="buttons">
        <button type="button" className="primary" onClick={() => { remember(posterKey(organizationId), 'printed'); print(); }}><Printer />Imprimir</button>
        <button type="button" className="secondary" onClick={() => { void navigator.clipboard.writeText(address).then(() => setCopied(true), () => {}); }}>{copied ? <CopyCheck /> : <Copy />}{copied ? 'Endereço copiado' : 'Copiar endereço'}</button>
      </div>
    </section>
  );
}
