import type { ExamSettings as ExamSettingsData, OrganizationSettings, PersonSettings, ProfessionalSettings, UnitSettings } from '@fluy/contracts/api';
import { defaultBrand } from '@fluy/contracts/brand';
import type { Permission } from '@fluy/contracts/permissions';
import { formatTyping, formatPhone } from '@fluy/contracts/phone';
import { Building2, FileText, KeyRound, MapPin, Save, TestTubes, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { Check, EditDialog } from '../EditDialog.tsx';
import { ExamSettings } from '../modules/exams/ExamSettings.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { Records } from '../Records.tsx';
import { beforeLeaving, Unsaved } from '../unsaved.tsx';
import { AccessLink, type Access } from './AccessLink.tsx';
import { suggestedPrivacy } from './privacy.ts';

const access: [Permission, string][] = [
  ['exams.view', 'Ver os próprios exames'], ['exams.view_all', 'Ver os exames de todos os médicos'], ['exams.register', 'Registrar exames'], ['exams.manage', 'Marcar como feito, mudar prazo, corrigir e cancelar'],
  ['exams.publish', 'Enviar, substituir e retirar resultados'], ['core.links', 'Avisar o tutor pelo WhatsApp'],
  ['core.customers', 'Corrigir o WhatsApp do tutor'], ['core.manage', 'Administrar a clínica: equipe, unidades e prazos'],
];
const all = access.map(([permission]) => permission);
const doctor: Permission[] = ['exams.view', 'exams.register', 'exams.manage', 'exams.publish', 'core.links'];
const roles: [string, Permission[]][] = [['Médico', doctor], ['Recepção', [...doctor, 'exams.view_all', 'core.customers']], ['Administração', all]];
const sameAccess = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item) => b.includes(item));
const roleOf = (permissions: readonly string[]) => roles.find(([, items]) => sameAccess(items, permissions))?.[0] ?? 'Acesso personalizado';

interface EditProps { organizationId: string; onSaved: () => void; onClose: () => void; onSignedOut: () => void }

function EditPerson({ person, professional, units, organizationId, onAccess, ...rest }: EditProps & { onAccess: (access: Access) => void; person?: PersonSettings | undefined; professional?: ProfessionalSettings | undefined; units: UnitSettings[] }) {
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
    const { id, code } = await api<{ id: string; code?: string }>('POST', '/api/settings/people', { id: saved, email, name, active, allUnits, unitIds, permissions }, organizationId);
    // Se o passo seguinte falhar, tentar de novo edita a pessoa em vez de convidar outra vez.
    setSaved(id);
    if (code) onAccess({ kind: 'invite', name, code });
    if (professional || performs) await api('POST', '/api/exams/settings/professionals', { id: professional?.id, name, userId: id, active: performs && active }, organizationId);
  }
  const [linkError, setLinkError] = useState('');
  async function newPassword() {
    setLinkError('');
    try {
      const { code } = await api<{ code: string }>('POST', '/api/settings/people/password', { id: person!.id }, organizationId);
      onAccess({ kind: 'recovery', name: person!.name, code });
      rest.onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return rest.onSignedOut();
      setLinkError(messageOf(failure));
    }
  }
  return (
    <EditDialog {...rest} title={person ? 'Editar pessoa' : 'Convidar pessoa'} action={person ? 'Salvar' : 'Criar convite'} changed={!sameAccess(permissions, person?.permissions ?? doctor)} save={save}>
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
      {person?.active && <button type="button" className="link" onClick={newPassword}><KeyRound />Gerar link para criar a senha</button>}
      {linkError && <p className="error" role="alert">{linkError}</p>}
    </EditDialog>
  );
}

function EditUnit({ unit, organizationId, ...rest }: EditProps & { unit?: UnitSettings | undefined }) {
  const [name, setName] = useState(unit?.name ?? '');
  const [active, setActive] = useState(unit?.active ?? true);
  const [phone, setPhone] = useState(formatTyping(unit?.phone ?? ''));
  return (
    <EditDialog {...rest} title={unit ? 'Editar unidade' : 'Nova unidade'} save={() => api('POST', '/api/settings/units', { id: unit?.id, name, active, phone }, organizationId)}>
      <label>Nome<input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>WhatsApp para os tutores (opcional)<PhoneInput maxLength={20} value={phone} onChange={setPhone} /></label>
      <p className="hint">Aparece na página do tutor no botão “Falar com a clínica”.</p>
      {unit && <Check checked={active} onChange={setActive}>Recebe novos exames</Check>}
    </EditDialog>
  );
}

function Clinic({ settings, organizationId, onSaved, onSignedOut }: { settings: OrganizationSettings; organizationId: string; onSaved: () => void; onSignedOut: () => void }) {
  const [name, setName] = useState(settings.name);
  const [color, setColor] = useState(settings.brandColor);
  const [privacy, setPrivacy] = useState(settings.privacyNotice ?? '');
  const [share, setShare] = useState(settings.shareCustomers);
  const current = JSON.stringify([name, color, privacy, share]);
  const [stored, setStored] = useState(current);
  const [status, setStatus] = useState<'' | 'saving' | 'saved'>('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus('saving');
    setError('');
    try {
      await api('POST', '/api/settings/organization', { name, brandColor: color, shareCustomers: share, privacyNotice: privacy }, organizationId);
      setStored(current);
      setStatus('saved');
      onSaved();
    } catch (failure) {
      setStatus('');
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setError(messageOf(failure));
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
      <label className="privacy">Aviso de privacidade
        <textarea rows={privacy ? 12 : 3} maxLength={6000} value={privacy} onChange={(event) => setPrivacy(event.target.value)} />
        <span className="hint">Aparece no rodapé da página do tutor. Em branco, não aparece. Quem responde pela clínica precisa ler e aprovar o texto antes de salvar.</span>
        {!privacy && <button type="button" className="link" onClick={() => { setPrivacy(suggestedPrivacy(name)); setStatus(''); }}><FileText />Começar com um texto sugerido</button>}
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={status === 'saving'}><Save />{status === 'saving' ? 'Salvando' : 'Salvar'}</button>
      <p role="status" className="hint">{current !== stored ? status !== 'saving' && 'Há mudanças não salvas.' : status === 'saved' && 'Alterações salvas.'}</p>
      <Unsaved dirty={current !== stored} />
    </form>
  );
}

const tabs = [['people', 'Equipe', Users], ['units', 'Unidades', MapPin], ['exams', 'Exames', TestTubes], ['clinic', 'Clínica', Building2]] as const;

export type SettingsTab = (typeof tabs)[number][0];

/** Configurações da clínica, para quem administra. */
export function Settings({ start, organizationId, onChanged, onSignedOut }: { start: SettingsTab; organizationId: string; onChanged: () => void; onSignedOut: () => void }) {
  const [tab, setTab] = useState(start);
  const [settings, setSettings] = useState<OrganizationSettings>();
  const [exams, setExams] = useState<ExamSettingsData>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [access, setAccess] = useState<Access>();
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
    onSaved: () => { setNotice(editing?.kind === 'person' && !editing.item ? 'Pessoa incluída na equipe. Se ela já usa o Fluy, entra com a mesma senha.' : ''); setEditing(undefined); saved(); },
  };
  return (
    <>
      <h1>Configurações</h1>
      <div className="chips tabs" role="group" aria-label="O que configurar">
        {tabs.map(([id, title, Icon]) => <button key={id} aria-pressed={tab === id} onClick={() => { if (id !== tab) beforeLeaving(() => { setTab(id); setNotice(''); }); }}><Icon />{title}</button>)}
      </div>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {tab === 'people' && <Records title="Equipe" icon={Users} add="Convidar" onAdd={() => { setNotice(''); setEditing({ kind: 'person' }); }} empty="Ninguém na equipe. Convide a primeira pessoa pelo e-mail."
        items={people.map((item) => ({ key: item.id, name: item.name, detail: `${roleOf(item.permissions)}${units.length > 1 ? `, ${unitsOf(item)}` : ''}`, off: !item.active, open: () => { setNotice(''); setEditing({ kind: 'person', item }); } }))} />}
      {tab === 'units' && <Records title="Unidades" icon={MapPin} add="Nova unidade" onAdd={() => setEditing({ kind: 'unit' })} empty="Nenhuma unidade. Cadastre pelo menos uma para registrar exames."
        items={units.map((item) => ({ key: item.id, name: item.name, detail: item.phone ? `WhatsApp ${formatPhone(item.phone)}` : 'Sem WhatsApp para os tutores', off: !item.active, open: () => setEditing({ kind: 'unit', item }) }))} />}
      {tab === 'exams' && <ExamSettings settings={exams} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} />}
      {tab === 'clinic' && <Clinic settings={settings} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} />}
      {access && !editing && <AccessLink access={access} organization={settings.name} onClose={() => setAccess(undefined)} />}
      {editing?.kind === 'person' && <EditPerson {...props} onAccess={setAccess} person={editing.item} units={units} professional={exams.professionals.find((item) => editing.item && item.userId === editing.item.id)} />}
      {editing?.kind === 'unit' && <EditUnit {...props} unit={editing.item} />}
    </>
  );
}
