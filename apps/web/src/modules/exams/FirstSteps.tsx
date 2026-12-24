import type { Panel } from '@fluy/contracts/api';
import { ChevronRight, Circle, CircleCheck } from 'lucide-react';

/** Primeiros passos de uma clínica nova, para quem administra. */
export function FirstSteps({ panel, onConfigure }: { panel: Panel; onConfigure: (tab: 'people' | 'exams') => void }) {
  const steps: [boolean, string, string, (() => void)?][] = [
    // A lista de exames já vem pronta; só aparece aqui se a clínica desativar todos.
    ...(panel.types.length ? [] : [[false, 'Cadastre os tipos de exame', 'Com o prazo de cada um, a lista mostra o que vence e o que atrasou.', () => onConfigure('exams')] as [boolean, string, string, () => void]]),
    [panel.professionals.length + panel.laboratories.length > 0, 'Crie o acesso da equipe', 'Cada pessoa com o próprio usuário. Marque “Faz exames” no cadastro dos médicos.', () => onConfigure('people')],
    [false, 'Registre o primeiro exame', 'Basta o WhatsApp do tutor, o nome do pet e o tipo de exame.'],
  ];
  return (
    <section className="steps">
      <h2>Primeiros passos</h2>
      <ol>
        {steps.map(([done, title, detail, open]) => {
          const content = <>{done ? <CircleCheck aria-label="Feito" /> : <Circle aria-label="A fazer" />}<span><strong>{title}</strong>{detail}</span></>;
          return <li key={title} className={done ? 'finished' : undefined}>{open && !done ? <button onClick={open}>{content}<ChevronRight /></button> : <div>{content}</div>}</li>;
        })}
      </ol>
    </section>
  );
}
