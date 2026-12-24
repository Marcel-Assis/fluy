import type { ExamCategory, ExamSettings as Settings, LaboratorySettings, ProfessionalSettings, TypeSettings } from '@fluy/contracts/api';
import { CalendarOff, FlaskConical, Stethoscope, TestTubes } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api.ts';
import { Check, EditDialog, type EditProps } from '../../EditDialog.tsx';
import { Records } from '../../Records.tsx';
import { byCategory, categories } from './categories.ts';
import { longDate } from './format.ts';

type Editing = { kind: 'type'; item?: TypeSettings } | { kind: 'professional'; item?: ProfessionalSettings } | { kind: 'laboratory'; item?: LaboratorySettings } | { kind: 'holiday'; item?: Settings['holidays'][number] };

function EditType({ item, organizationId, ...rest }: EditProps & { item?: TypeSettings | undefined }) {
  const [name, setName] = useState(item?.name ?? '');
  const [days, setDays] = useState(String(item?.days ?? 3));
  const [businessDays, setBusinessDays] = useState(item?.businessDays ?? true);
  const [active, setActive] = useState(item?.active ?? true);
  const [category, setCategory] = useState<ExamCategory>(item?.category ?? 'other');
  return (
    <EditDialog {...rest} title={item ? 'Editar tipo de exame' : 'Novo tipo de exame'}
      save={() => api('POST', '/api/exams/settings/types', { id: item?.id, name, days: Number(days), businessDays, active, category }, organizationId)}>
      <label>Nome<input required maxLength={120} placeholder="Radiografia" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Categoria<select value={category} onChange={(event) => setCategory(event.target.value as ExamCategory)}>{categories.map(({ id, name: label }) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Prazo do resultado, em dias<input type="number" inputMode="numeric" required min={0} max={365} step={1} value={days} onChange={(event) => setDays(event.target.value)} /></label>
      <Check checked={businessDays} onChange={setBusinessDays}>Contar só dias úteis</Check>
      {item && <Check checked={active} onChange={setActive}>Disponível para novos exames</Check>}
      {item && <p className="hint">O novo prazo vale só para os próximos exames.</p>}
    </EditDialog>
  );
}

/** Profissionais e laboratórios: só nome e situação. */
function EditName({ item, title, path, organizationId, extra, ...rest }: EditProps & { item?: { id: string; name: string; active: boolean } | undefined; title: string; path: string; extra?: object }) {
  const [name, setName] = useState(item?.name ?? '');
  const [active, setActive] = useState(item?.active ?? true);
  return (
    <EditDialog {...rest} title={title} save={() => api('POST', path, { id: item?.id, name, active, ...extra }, organizationId)}>
      <label>Nome<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
      {item && <Check checked={active} onChange={setActive}>Disponível para novos exames</Check>}
    </EditDialog>
  );
}

function EditHoliday({ item, organizationId, ...rest }: EditProps & { item?: Settings['holidays'][number] | undefined }) {
  const [day, setDay] = useState(item?.day ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [remove, setRemove] = useState(false);
  const [works, setWorks] = useState(item?.works ?? false);
  if (item?.national) {
    return (
      <EditDialog {...rest} title={item.description} save={() => api('POST', '/api/exams/settings/holidays', { day, description, works, remove: !works }, organizationId)}>
        <p>Feriado nacional, {longDate(day)} de {day.slice(0, 4)}.</p>
        <Check checked={works} onChange={setWorks}>A clínica trabalha neste dia</Check>
        <p className="hint">Marcado, o dia conta nos prazos em dias úteis dos próximos exames.</p>
      </EditDialog>
    );
  }
  return (
    <EditDialog {...rest} title={item ? 'Editar feriado' : 'Novo feriado'} action={remove ? 'Remover feriado' : 'Salvar'}
      save={() => api('POST', '/api/exams/settings/holidays', { day, description, remove }, organizationId)}>
      <label>Data<input type="date" required disabled={!!item} value={day} onChange={(event) => setDay(event.target.value)} /></label>
      <label>Nome<input required maxLength={120} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      {item && <Check checked={remove} onChange={setRemove}>Remover este feriado</Check>}
    </EditDialog>
  );
}

export function ExamSettings({ settings, organizationId, onSaved, onSignedOut }: { settings: Settings; organizationId: string; onSaved: () => void; onSignedOut: () => void }) {
  const [editing, setEditing] = useState<Editing>();
  const props: EditProps = { organizationId, onSignedOut, onClose: () => setEditing(undefined), onSaved: () => { setEditing(undefined); onSaved(); } };
  const deadline = ({ days, businessDays }: TypeSettings) => days === 0 ? 'Resultado no mesmo dia' : `Resultado em ${days} ${businessDays ? (days === 1 ? 'dia útil' : 'dias úteis') : (days === 1 ? 'dia' : 'dias')}`;
  return (
    <>
      <Records title="Tipos de exame" icon={TestTubes} hint="Os mais comuns já vêm prontos, com um prazo inicial. Toque em um exame para mudar o prazo ou desativar." add="Novo tipo" onAdd={() => setEditing({ kind: 'type' })} empty="Cadastre o primeiro tipo para poder registrar exames."
        groups={byCategory(settings.types).map(({ id, name, icon, items }) => ({ key: id, name, icon, items: items.map((item) => ({ key: item.id, name: item.name, detail: deadline(item), off: !item.active, open: () => setEditing({ kind: 'type', item }) })) }))} />
      <Records title="Quem faz os exames" icon={Stethoscope} hint="Quem tem acesso ao Fluy entra aqui ao marcar “Faz exames” no cadastro da equipe." add="Novo profissional" onAdd={() => setEditing({ kind: 'professional' })} empty="Nenhum profissional ainda."
        items={settings.professionals.map((item) => ({ key: item.id, name: item.name, detail: item.userId ? 'Com acesso ao Fluy' : 'Sem acesso ao Fluy', off: !item.active, open: () => setEditing({ kind: 'professional', item }) }))} />
      <Records title="Laboratórios" icon={FlaskConical} hint="Só se a clínica manda exames para fora." add="Novo laboratório" onAdd={() => setEditing({ kind: 'laboratory' })} empty="Nenhum laboratório."
        items={settings.laboratories.map((item) => ({ key: item.id, name: item.name, off: !item.active, open: () => setEditing({ kind: 'laboratory', item }) }))} />
      <Records title="Feriados" icon={CalendarOff} hint="Não contam nos prazos em dias úteis. Os nacionais já vêm prontos; inclua os da sua cidade e estado, e o Carnaval e o Corpus Christi, se a clínica fechar." add="Novo feriado" onAdd={() => setEditing({ kind: 'holiday' })} empty="Nenhum feriado cadastrado."
        items={settings.holidays.map((item) => ({ key: item.day, name: item.description, detail: `${longDate(item.day)} de ${item.day.slice(0, 4)}${item.national ? `, nacional${item.works ? ', a clínica trabalha' : ''}` : ''}`, open: () => setEditing({ kind: 'holiday', item }) }))} />
      {editing?.kind === 'type' && <EditType {...props} item={editing.item} />}
      {editing?.kind === 'professional' && <EditName {...props} item={editing.item} title={editing.item ? 'Editar profissional' : 'Novo profissional'} path="/api/exams/settings/professionals" extra={{ userId: editing.item?.userId }} />}
      {editing?.kind === 'laboratory' && <EditName {...props} item={editing.item} title={editing.item ? 'Editar laboratório' : 'Novo laboratório'} path="/api/exams/settings/laboratories" />}
      {editing?.kind === 'holiday' && <EditHoliday {...props} item={editing.item} />}
    </>
  );
}
