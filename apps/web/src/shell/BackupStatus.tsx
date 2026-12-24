import type { OrganizationSettings } from '@fluy/contracts/api';
import { CircleAlert, CircleCheck } from 'lucide-react';

/** Diz à administração se os dados têm cópia. Cuidar de um atraso é com o Fluy, não com a clínica. */
export function BackupStatus({ backup: { copiedAt, late } }: { backup: OrganizationSettings['backup'] }) {
  const last = copiedAt && new Date(copiedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <section className="counter">
      <h2>Cópia de segurança</h2>
      <p className={late ? 'notice info error' : 'notice info'}>
        {late ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
        <span>{late ? 'A cópia está atrasada. O Fluy é avisado sozinho; você não precisa fazer nada.' : 'Em dia. Cadastros, laudos e imagens são copiados sozinhos, todo dia.'}{last && ` Última cópia: ${last}.`}</span>
      </p>
    </section>
  );
}
