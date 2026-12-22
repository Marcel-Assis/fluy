import type { ExamSettings as ExamSettingsData, OrganizationSettings, PersonSettings, ProfessionalSettings, UnitSettings } from '@fluy/contracts/api';
import { defaultBrand } from '@fluy/contracts/brand';
import type { Permission } from '@fluy/contracts/permissions';
import { Building2, MapPin, Save, TestTubes, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { Check, EditDialog } from '../EditDialog.tsx';
import { ExamSettings } from '../modules/exams/ExamSettings.tsx';
import { Records } from '../Records.tsx';

const access: [Permission, string][] = [
  ['exams.view', 'Ver os próprios exames'], ['exams.view_all', 'Ver os exames de todos os médicos'], ['exams.register', 'Registrar exames'], ['exams.manage', 'Marcar exames como feitos'],
  ['exams.publish', 'Enviar, substituir e retirar resultados'], ['core.links', 'Avisar o tutor pelo WhatsApp'],
  ['core.customers', 'Corrigir o WhatsApp do tutor'], ['core.manage', 'Administrar a clínica: equipe, unidades e prazos'],
];
const all = access.map(([permission]) => permission);
const doctor: Permission[] = ['exams.view', 'exams.register', 'exams.manage', 'exams.publish', 'core.links'];
const roles: [string, Permission[]][] = [['Médico', doctor], ['Recepção', [...doctor, 'exams.view_all', 'core.customers']], ['Administração', all]];
const sameAccess = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item) => b.includes(item));
const roleOf = (permissions: readonly string[]) => roles.find(([, items]) => sameAccess(items, permissions))?.[0] ?? 'Acesso personalizado';

interface EditProps { organizationId: string; onSaved: () => void; onClose: () => void; onSignedOut: () => void }

function EditPerson({ person, professional, units, organizationId, ...rest }: EditProps & { person?: PersonSettings | undefined; professional?: ProfessionalSettings | undefined; units: UnitSettings[] }) {
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState('');
  const [permissions, setPermissions] = useState<string[]>(person?.permissions ?? doctor);
  const [performs, setPerforms] = useState(person ? !!professional?.active : true);
  const [allUnits, setAllUnits] = useState(person?.allUnits ?? units.length === 1);
  const [unitIds, setUnitIds] = useState<string[]>(person?.unitIds ?? []);
  const [active, setActive] = useState(person?.active ?? true);
  const [saved, setSaved] = useState(person?.id);
  const toggle = (list: string[], item: string, on: boolean) => (on ? [...list, item] : list.filter((other) => other !== item));

  async function save() {
    const { id } = await api<{ id: string }>('POST', '/api/settings/people', { id: saved, email, name, active, allUnits, unitIds, permissions }, organizationId);
    // Se o passo seguinte falhar, tentar de novo edita a pessoa em vez de convidar outra vez.
    setSaved(id);
    if (professional || performs) await api('POST', '/api/exams/settings/professionals', { id: professional?.id, name, userId: id, active: performs && active }, organizationId);
  }
  return (
    <EditDialog {...rest} title={person ? 'Editar pessoa' : 'Convidar pessoa'} action={person ? 'Salvar' : 'Enviar convite'} save={save}>
      <label>Nome<input required maxLength={100} placeholder="Dra. Camila" value={name} onChange={(event) => setName(event.target.value)} /></label>
      {person ? <p className="hint">{person.email}</p>
        : <label>E-mail<input type="email" required maxLength={254} autoComplete="off" value={email} disabled={!!saved} onChange={(event) => setEmail(event.target.value)} /></label>}
      <fieldset>
        <legend>Função</legend>
        <div className="chips">
          {roles.map(([title, items]) => <button key={title} type="button" aria-pressed={sameAccess(items, permissions)} onClick={() => { setPermissions(items); if (!person) setPerforms(title === 'Médico'); }}>{title}</button>)}
        </div>
      </fieldset>
      <details>
        <summary>O que esta pessoa pode fazer</summary>
        {access.map(([permission, title]) => <Check key={permission} checked={permissions.includes(permission)} onChange={(on) => setPermissions(toggle(permissions, permission, on))}>{title}</Check>)}
      </details>
      <Check checked={performs} onChange={setPerforms}>Faz exames</Check>
      {units.length > 1 && (
        <fieldset>
          <legend>Unidades</legend>
          <div>
            <Check checked={allUnits} onChange={setAllUnits}>Todas, inclusive as novas</Check>
            {!allUnits && units.filter((unit) => unit.active || unitIds.includes(unit.id)).map((unit) => <Check key={unit.id} checked={unitIds.includes(unit.id)} onChange={(on) => setUnitIds(toggle(unitIds, unit.id, on))}>{unit.name}</Check>)}
          </div>
        </fieldset>
      )}
      {person && <Check checked={active} onChange={setActive}>Pode entrar no sistema</Check>}
    </EditDialog>
  );
}

function EditUnit({ unit, organizationId, ...rest }: EditProps & { unit?: UnitSettings | undefined }) {
  const [name, setName] = useState(unit?.name ?? '');
  const [active, setActive] = useState(unit?.active ?? true);
  return (
    <EditDialog {...rest} title={unit ? 'Editar unidade' : 'Nova unidade'} save={() => api('POST', '/api/settings/units', { id: unit?.id, name, active }, organizationId)}>
      <label>Nome<input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
      {unit && <Check checked={active} onChange={setActive}>Recebe novos exames</Check>}
    </EditDialog>
  );
}

function Clinic({ settings, organizationId, onSaved, onSignedOut }: { settings: OrganizationSettings; organizationId: string; onSaved: () => void; onSignedOut: () => void }) {
  const [name, setName] = useState(settings.name);
  const [color, setColor] = useState(settings.brandColor);
  const [share, setShare] = useState(settings.shareCustomers);
  const [status, setStatus] = useState<'' | 'saving' | 'saved'>('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus('saving');
    setError('');
    try {
      await api('POST', '/api/settings/organization', { name, brandColor: color, shareCustomers: share }, organizationId);
      setStatus('saved');
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
      setStatus('');
    }
  }
  return (
    <form className="clinic" onSubmit={submit} onChange={() => setStatus((now) => (now === 'saved' ? '' : now))}>
      <label>Nome da clínica<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <div>
        <Check checked={color !== null} onChange={(on) => setColor(on ? settings.brandColor ?? defaultBrand : null)}>Usar a cor da clínica</Check>
        {color !== null && <label className="color"><input type="color" value={color} onChange={(event) => setColor(event.target.value)} /><span>Cor usada nos botões e na página do tutor. O tom pode escurecer para o texto ficar legível.</span></label>}
      </div>
      <div>
        <Check checked={share} onChange={setShare}>Unidades compartilham tutores e pets</Check>
        <p className="hint">Desligado, cada unidade cadastra os seus. Mudar não apaga nenhum cadastro.</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={status === 'saving'}><Save />{status === 'saving' ? 'Salvando' : 'Salvar'}</button>
      <p role="status" className="hint">{status === 'saved' && 'Alterações salvas.'}</p>
    </form>
  );
}

const tabs = [['people', 'Equipe', Users], ['units', 'Unidades', MapPin], ['exams', 'Exames', TestTubes], ['clinic', 'Clínica', Building2]] as const;

/** Configurações da clínica, para quem administra. */
export function Settings({ organizationId, onChanged, onSignedOut }: { organizationId: string; onChanged: () => void; onSignedOut: () => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('people');
  const [settings, setSettings] = useState<OrganizationSettings>();
  const [exams, setExams] = useState<ExamSettingsData>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<{ kind: 'person'; item?: PersonSettings } | { kind: 'unit'; item?: UnitSettings }>();

  const load = useCallback(() => {
    setError('');
    Promise.all([api<OrganizationSettings>('GET', '/api/settings', undefined, organizationId), api<ExamSettingsData>('GET', '/api/exams/settings', undefined, organizationId)]).then(([base, module]) => {
      setSettings(base);
      setExams(module);
    }, (failure) => {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
  }, [organizationId, onSignedOut]);
  useEffect(load, [load]);
  // O nome, a cor, as unidades e as permissões também aparecem fora desta tela.
  const saved = () => { load(); onChanged(); };

  if (!settings || !exams) return error ? <><p className="error" role="alert">{error}</p><button className="primary" onClick={load}>Tentar de novo</button></> : <p>Carregando</p>;
  const { units, people } = settings;
  const unitsOf = (person: PersonSettings) => person.allUnits ? 'todas as unidades' : units.filter((unit) => person.unitIds.includes(unit.id)).map((unit) => unit.name).join(', ');
  const props: EditProps = {
    organizationId, onSignedOut, onClose: () => setEditing(undefined),
    onSaved: () => { setNotice(editing?.kind === 'person' && !editing.item ? 'Pessoa incluída na equipe. Se ela ainda não usa o Fluy, vai receber um e-mail para criar a senha.' : ''); setEditing(undefined); saved(); },
  };
  return (
    <>
      <h1>Configurações</h1>
      <div className="chips tabs" role="group" aria-label="O que configurar">
        {tabs.map(([id, title, Icon]) => <button key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setNotice(''); }}><Icon />{title}</button>)}
      </div>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {tab === 'people' && <Records title="Equipe" icon={Users} add="Convidar" onAdd={() => { setNotice(''); setEditing({ kind: 'person' }); }} empty="Ninguém na equipe."
        items={people.map((item) => ({ key: item.id, name: item.name, detail: `${roleOf(item.permissions)}${units.length > 1 ? `, ${unitsOf(item)}` : ''}`, off: !item.active, open: () => { setNotice(''); setEditing({ kind: 'person', item }); } }))} />}
      {tab === 'units' && <Records title="Unidades" icon={MapPin} add="Nova unidade" onAdd={() => setEditing({ kind: 'unit' })} empty="Nenhuma unidade."
        items={units.map((item) => ({ key: item.id, name: item.name, off: !item.active, open: () => setEditing({ kind: 'unit', item }) }))} />}
      {tab === 'exams' && <ExamSettings settings={exams} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} />}
      {tab === 'clinic' && <Clinic settings={settings} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} />}
      {editing?.kind === 'person' && <EditPerson {...props} person={editing.item} units={units} professional={exams.professionals.find((item) => editing.item && item.userId === editing.item.id)} />}
      {editing?.kind === 'unit' && <EditUnit {...props} unit={editing.item} />}
    </>
  );
}
