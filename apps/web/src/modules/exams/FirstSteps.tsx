import type { Organization, OrganizationSettings, Panel } from '@fluy/contracts/api';
import { ChevronRight, Circle, CircleCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api.ts';
import { posterKey, remembered } from '../../remember.ts';

/** Telas de Configurações que os passos abrem. */
export type SetupScreen = 'people' | 'units' | 'exams' | 'poster';

/** Primeiros passos de uma clínica nova, para quem administra. */
export function FirstSteps({ organization, panel, onConfigure, onRegister }: { organization: Organization; panel: Panel; onConfigure: (start: SetupScreen) => void; onRegister: () => void }) {
  const [settings, setSettings] = useState<OrganizationSettings | null>();
  useEffect(() => {
    let current = true;
    // Se a leitura falhar, os passos aparecem como não feitos, e cada um continua abrindo a tela dele.
    api<OrganizationSettings>('GET', '/api/settings', undefined, organization.id).then((loaded) => { if (current) setSettings(loaded); }, () => { if (current) setSettings(null); });
    return () => { current = false; };
  }, [organization]);
  if (settings === undefined) return null;
  const units = settings?.units.filter((unit) => unit.active) ?? [];
  const steps: [boolean, string, string, () => void][] = [
    // A lista de exames já vem pronta; só aparece aqui se a clínica desativar todos.
    ...(panel.types.length ? [] : [[false, 'Cadastre os tipos de exame', 'Com o prazo de cada um, a lista mostra o que vence e o que atrasou.', () => onConfigure('exams')] as [boolean, string, string, () => void]]),
    // Quem administra já está na equipe: o passo só termina com mais alguém.
    [(settings?.people.length ?? 0) > 1, 'Crie a equipe', 'Um acesso para cada médico e para a recepção.', () => onConfigure('people')],
    [units.length > 0 && units.every((unit) => unit.phone), units.length > 1 ? 'Informe o WhatsApp de cada unidade' : 'Informe o WhatsApp da unidade', 'Com ele, o tutor vê o botão “Falar com a clínica”.', () => onConfigure('units')],
    [remembered(posterKey(organization.id)) !== null, 'Imprima o cartaz com QR code', 'No balcão, o tutor aponta a câmera e entra sozinho.', () => onConfigure('poster')],
    [false, 'Registre o primeiro exame', 'Basta o WhatsApp e o CPF do tutor, o nome do pet e o exame.', onRegister],
  ];
  return (
    <section className="steps">
      <h2>Primeiros passos</h2>
      <ol>
        {steps.map(([done, title, detail, open]) => {
          const content = <>{done ? <CircleCheck aria-label="Feito" /> : <Circle aria-label="A fazer" />}<span><strong>{title}</strong>{detail}</span></>;
          return <li key={title} className={done ? 'finished' : undefined}>{done ? <div>{content}</div> : <button onClick={open}>{content}<ChevronRight /></button>}</li>;
        })}
      </ol>
    </section>
  );
}
