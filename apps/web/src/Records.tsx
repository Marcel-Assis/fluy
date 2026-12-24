import { ChevronRight, Plus, type LucideIcon } from 'lucide-react';

interface Group { key: string; name: string; icon: LucideIcon; items: Item[] }
interface Item { key: string; name: string; detail?: string; off?: boolean; open: () => void }

function Items({ items }: { items: Item[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.key}>
          <button onClick={item.open}>
            <span><strong>{item.name}</strong>{item.detail}</span>
            <span className="muted">{item.off && 'Desativado'}<ChevronRight /></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Lista de cadastros: tocar em um item abre a edição. */
export function Records({ title, icon: Icon, hint, add, onAdd, empty, items = [], groups }: {
  title: string; icon: LucideIcon; hint?: string; add: string; onAdd: () => void; empty: string; items?: Item[];
  /** Para listas longas: cada grupo abre com um toque. */
  groups?: Group[];
}) {
  return (
    <section className="records">
      <div className="heading"><div><h2><Icon />{title}</h2>{hint && <p className="hint">{hint}</p>}</div><button className="secondary" onClick={onAdd}><Plus />{add}</button></div>
      {groups?.map(({ key, name, icon: GroupIcon, items: inside }) => (
        <details key={key}><summary><GroupIcon />{name}<span className="muted">{inside.length}</span><ChevronRight /></summary><Items items={inside} /></details>
      ))}
      {items.length > 0 && <Items items={items} />}
      {!items.length && !groups?.length && <p className="muted">{empty}</p>}
    </section>
  );
}
