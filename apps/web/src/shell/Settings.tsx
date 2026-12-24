import type { ExamSettings as ExamSettingsData, OrganizationSettings, PersonSettings, UnitSettings } from '@fluy/contracts/api';
import { defaultBrand } from '@fluy/contracts/brand';
import { loginOf } from '@fluy/contracts/login';
import { formatTyping, formatPhone } from '@fluy/contracts/phone';
import { Building2, FileText, MapPin, Save, TestTubes, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../api.ts';
import { Check, EditDialog, type EditProps } from '../EditDialog.tsx';
import { ExamSettings } from '../modules/exams/ExamSettings.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import { Records } from '../Records.tsx';
import { beforeLeaving, Unsaved } from '../unsaved.tsx';
import { AccessCard, type Access } from './AccessCard.tsx';
import { EditPerson, RemovePerson, ResetPassword, roleOf } from './People.tsx';
import { suggestedPrivacy } from '../privacy.ts';
import { BackupStatus } from './BackupStatus.tsx';
import { TutorAddress } from './TutorAddress.tsx';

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
        <span className="hint">Aparece na página do tutor, em “Privacidade”. Em branco, vale o texto padrão do Fluy. Quem responde pela clínica precisa ler o texto e ajustar o que for diferente.</span>
        {!privacy && <button type="button" className="link" onClick={() => { setPrivacy(suggestedPrivacy(name)); setStatus(''); }}><FileText />Ver e editar o texto padrão</button>}
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={status === 'saving'}><Save />{status === 'saving' ? 'Salvando' : 'Salvar'}</button>
      <p role="status" className="hint">{current !== stored ? status !== 'saving' && 'Há mudanças não salvas.' : status === 'saved' && 'Alterações salvas.'}</p>
      <Unsaved dirty={current !== stored} />
    </form>
  );
}

const tabs = [['people', 'Equipe', Users], ['units', 'Unidades', MapPin], ['exams', 'Tipos de exame', TestTubes], ['clinic', 'Clínica', Building2]] as const;

export type SettingsTab = (typeof tabs)[number][0];
/** Onde abrir: uma aba ou o cartaz do balcão, no fim da aba Clínica. */
export type SettingsStart = SettingsTab | 'poster';

/** Configurações da clínica, para quem administra. */
export function Settings({ start, user, organizationId, onChanged, onSignedOut }: { start: SettingsStart; user: string; organizationId: string; onChanged: () => void; onSignedOut: () => void }) {
  const [tab, setTab] = useState<SettingsTab>(start === 'poster' ? 'clinic' : start);
  const [settings, setSettings] = useState<OrganizationSettings>();
  const [exams, setExams] = useState<ExamSettingsData>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [access, setAccess] = useState<Access>();
  const [editing, setEditing] = useState<{ kind: 'person'; item?: PersonSettings } | { kind: 'password' | 'remove'; item: PersonSettings } | { kind: 'unit'; item?: UnitSettings }>();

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
    onSaved: () => {
      if (editing?.kind === 'remove') setNotice(`${editing.item.name} saiu da equipe.`);
      setEditing(undefined);
      saved();
    },
  };
  return (
    <>
      <h1>Configurações</h1>
      <div className="chips tabs" role="group" aria-label="O que configurar">
        {tabs.map(([id, title, Icon]) => <button key={id} aria-pressed={tab === id} onClick={() => { if (id !== tab) beforeLeaving(() => { setTab(id); setNotice(''); }); }}><Icon />{title}</button>)}
      </div>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {tab === 'people' && <Records title="Equipe" icon={Users} add="Nova pessoa" onAdd={() => { setNotice(''); setEditing({ kind: 'person' }); }} empty="Ninguém na equipe. Crie o acesso da primeira pessoa."
        items={people.map((item) => ({ key: item.id, name: item.id === user ? `${item.name} (você)` : item.name, detail: [roleOf(item.permissions), loginOf(item.email), units.length > 1 && unitsOf(item), item.active && !item.signedIn && 'ainda não entrou'].filter(Boolean).join(', '), off: !item.active, open: () => { setNotice(''); setEditing({ kind: 'person', item }); } }))} />}
      {tab === 'units' && <Records title="Unidades" icon={MapPin} add="Nova unidade" onAdd={() => setEditing({ kind: 'unit' })} empty="Nenhuma unidade. Cadastre pelo menos uma para registrar exames."
        items={units.map((item) => ({ key: item.id, name: item.name, detail: item.phone ? `WhatsApp ${formatPhone(item.phone)}` : 'Sem WhatsApp para os tutores', off: !item.active, open: () => setEditing({ kind: 'unit', item }) }))} />}
      {tab === 'exams' && <ExamSettings settings={exams} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} />}
      {tab === 'clinic' && <><Clinic settings={settings} organizationId={organizationId} onSaved={saved} onSignedOut={onSignedOut} /><BackupStatus backup={settings.backup} /><TutorAddress organization={settings.name} organizationId={organizationId} focus={start === 'poster'} /></>}
      {access && !editing && <AccessCard access={access} organization={settings.name} onClose={() => setAccess(undefined)} />}
      {editing?.kind === 'person' && <EditPerson {...props} onAccess={setAccess} onExisting={() => setNotice('Pessoa incluída na equipe. Ela já usa o Fluy em outra clínica e entra com a senha que já tem.')} person={editing.item} units={units} professionals={exams.professionals} self={editing.item?.id === user}
        onPassword={() => editing.item && setEditing({ kind: 'password', item: editing.item })} onRemove={() => editing.item && setEditing({ kind: 'remove', item: editing.item })} />}
      {editing?.kind === 'password' && <ResetPassword {...props} person={editing.item} onAccess={setAccess} />}
      {editing?.kind === 'remove' && <RemovePerson {...props} person={editing.item} professionals={exams.professionals} />}
      {editing?.kind === 'unit' && <EditUnit {...props} unit={editing.item} />}
    </>
  );
}
