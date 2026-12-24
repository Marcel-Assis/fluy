import type { PersonSettings, ProfessionalSettings, UnitSettings } from '@fluy/contracts/api';
import { isUsername, loginOf, suggestLogin } from '@fluy/contracts/login';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { minimumPassword, type Permission } from '@fluy/contracts/permissions';
import { KeyRound, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Check, EditDialog, type EditProps } from '../EditDialog.tsx';
import { PhoneInput } from '../PhoneInput.tsx';
import type { Access } from './AccessCard.tsx';
import { temporaryPassword } from './temporary.ts';

const access: [Permission, string][] = [
  ['exams.view', 'Ver os próprios exames'], ['exams.view_all', 'Ver os exames de todos os médicos'], ['exams.register', 'Registrar exames'], ['exams.manage', 'Marcar como feito, mudar prazo, corrigir e cancelar'],
  ['exams.publish', 'Enviar, substituir e retirar resultados'], ['core.links', 'Anotar contatos com o tutor'],
  ['core.customers', 'Corrigir os dados do tutor'], ['core.manage', 'Administrar a clínica: equipe, unidades e prazos'],
];
const all = access.map(([permission]) => permission);
const doctor: Permission[] = ['exams.view', 'exams.register', 'exams.manage', 'exams.publish', 'core.links'];
const roles: [string, Permission[], string][] = [
  ['Médico', doctor, 'Registra exames, envia resultados e anota contatos. Vê só os próprios exames.'],
  ['Recepção', [...doctor, 'exams.view_all', 'core.customers'], 'Cuida dos exames de todos os médicos e corrige os dados do tutor.'],
  ['Administração', all, 'Faz tudo, inclusive criar contas, trocar senhas e mudar as configurações.'],
];
const sameAccess = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item) => b.includes(item));
const roleFor = (permissions: readonly string[]) => roles.find(([, items]) => sameAccess(items, permissions));
export const roleOf = (permissions: readonly string[]) => roleFor(permissions)?.[0] ?? 'Acesso personalizado';

function TemporaryPassword({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div>
      <label>Senha provisória<input required minLength={minimumPassword} maxLength={72} autoComplete="off" autoCapitalize="none" spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} /></label>
      <button type="button" className="link" onClick={() => onChange(temporaryPassword())}><RefreshCw />Gerar outra</button>
      <p className="hint">Serve só para o primeiro acesso: ao entrar, a pessoa cria a senha dela.</p>
    </div>
  );
}

/** Quem assume os exames em aberto de quem vai perder o acesso. */
function HandOver({ from, professionals, value, onChange }: { from: ProfessionalSettings; professionals: ProfessionalSettings[]; value: string; onChange: (id: string) => void }) {
  const others = professionals.filter((item) => item.active && item.id !== from.id);
  return (
    <div className="stack">
      <p className="notice">{from.name} tem {from.open === 1 ? '1 exame sem resultado' : `${from.open} exames sem resultado`}.</p>
      {others.length > 0 && (
        <label>Quem assume?
          <select value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="">Decidir depois, em cada exame</option>
            {others.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
const handOver = (from: ProfessionalSettings | undefined, to: string, organizationId: string) =>
  from && to ? api('POST', '/api/exams/settings/hand-over', { from: from.id, to }, organizationId) : undefined;

interface PersonProps extends EditProps { professionals: ProfessionalSettings[] }
const professionalOf = (person: PersonSettings | undefined, professionals: ProfessionalSettings[]) => person && professionals.find((item) => item.userId === person.id);

export function EditPerson({ person, professionals, units, self, organizationId, onAccess, onExisting, onPassword, onRemove, ...rest }: PersonProps & {
  person?: PersonSettings | undefined; units: UnitSettings[]; self: boolean; onAccess: (access: Access) => void; onExisting: () => void; onPassword: () => void; onRemove: () => void;
}) {
  const professional = professionalOf(person, professionals);
  const [name, setName] = useState(person?.name ?? '');
  const [login, setLogin] = useState(person ? loginOf(person.email) : '');
  const [typedLogin, setTypedLogin] = useState(false);
  const [password, setPassword] = useState(temporaryPassword);
  const [permissions, setPermissions] = useState<string[]>(person?.permissions ?? doctor);
  const [performs, setPerforms] = useState(person ? !!professional?.active : true);
  const [allUnits, setAllUnits] = useState(person?.allUnits ?? units.length === 1);
  const [unitIds, setUnitIds] = useState<string[]>(person?.unitIds ?? []);
  const [phone, setPhone] = useState(formatPhone(person?.phone ?? ''));
  // Em quem é novo, usuário e senha já vêm prontos e ficam resumidos em uma linha.
  const [credentials, setCredentials] = useState(!!person);
  const [active, setActive] = useState(person?.active ?? true);
  const [heir, setHeir] = useState('');
  const [saved, setSaved] = useState(person?.id);
  const toggle = (list: string[], item: string, on: boolean) => (on ? [...list, item] : list.filter((other) => other !== item));
  const role = roleFor(permissions);
  // Do médico já se espera que faça exames. Em acesso personalizado também fica dentro, para não mudar de lugar ao marcar as permissões.
  const inside = !role || role[0] === 'Médico' || (!person && role[0] === 'Recepção');
  const performing = <Check checked={performs} onChange={setPerforms}>Faz exames</Check>;

  async function save() {
    const whatsapp = phone.trim() ? normalizePhone(phone) : null;
    if (phone.trim() && !whatsapp) throw new Error('Confira o WhatsApp: DDD e 9 números.');
    if (!login) {
      setCredentials(true);
      throw new Error('Escolha um usuário para a pessoa entrar.');
    }
    // Em quem já existe, o usuário só vai quando mudou.
    const newLogin = !saved || (person && login !== loginOf(person.email)) ? login : undefined;
    const { id, existing } = await api<{ id: string; existing?: boolean }>('POST', '/api/settings/people', { id: saved, login: newLogin, ...(!saved && { password }), name, active, allUnits, unitIds, permissions, phone: whatsapp ?? '' }, organizationId)
      // O usuário sugerido pode já existir: a pessoa precisa ver o campo para trocar.
      .catch((failure: unknown) => { setCredentials(true); throw failure; });
    // Se o passo seguinte falhar, tentar de novo edita a pessoa em vez de criar outra conta.
    if (existing) onExisting();
    else if (!saved) onAccess({ name, login: login.trim().toLowerCase(), password, phone: whatsapp, isNew: true });
    setSaved(id);
    if (!active) await handOver(professional, heir, organizationId);
    if (professional || performs) await api('POST', '/api/exams/settings/professionals', { id: professional?.id, name, userId: id, active: performs && active }, organizationId);
  }
  return (
    <EditDialog {...rest} title={person ? 'Editar pessoa' : 'Nova pessoa'} action={person ? 'Salvar' : 'Criar acesso'} changed={!sameAccess(permissions, person?.permissions ?? doctor)} save={save}>
      <label>Nome<input required maxLength={100} placeholder="Dra. Camila Souza" autoComplete="off" value={name} onChange={(event) => {
        setName(event.target.value);
        if (!person && !typedLogin && !saved) setLogin(suggestLogin(event.target.value));
      }} /></label>
      <fieldset>
        <legend>Função</legend>
        <div className="chips">
          {roles.map(([title, items]) => <button key={title} type="button" aria-pressed={sameAccess(items, permissions)} disabled={self && title !== 'Administração'} onClick={() => { setPermissions(items); if (!person || title === 'Médico') setPerforms(title === 'Médico'); }}>{title}</button>)}
        </div>
        <p className="hint">{self ? 'Você não pode tirar o seu próprio acesso de administração.' : role ? role[2] : 'Permissões escolhidas uma a uma, abaixo.'}</p>
      </fieldset>
      <details>
        <summary>Permissões</summary>
        {access.map(([permission, title]) => (
          // Sem ver os próprios exames, a lista não abre; sem administrar, quem edita a si mesmo se trancaria para fora.
          <Check key={permission} checked={permissions.includes(permission)} disabled={permission === 'exams.view' && permissions.includes(permission) || self && permission === 'core.manage'}
            onChange={(on) => setPermissions(toggle(permissions, permission, on))}>{title}</Check>
        ))}
        {inside && performing}
      </details>
      {!inside && performing}
      {units.length > 1 && (
        <fieldset>
          <legend>Unidades</legend>
          <div>
            <Check checked={allUnits} onChange={setAllUnits}>Todas, inclusive as novas</Check>
            {!allUnits && units.filter((unit) => unit.active || unitIds.includes(unit.id)).map((unit) => <Check key={unit.id} checked={unitIds.includes(unit.id)} onChange={(on) => setUnitIds(toggle(unitIds, unit.id, on))}>{unit.name}</Check>)}
          </div>
        </fieldset>
      )}
      <div>
        <label>WhatsApp (opcional)<PhoneInput autoComplete="off" value={phone} onChange={setPhone} /></label>
        <p className="hint">Para falar direto com a pessoa. Só vê quem administra ou cobra resultados.</p>
      </div>
      {!credentials ? (
        <div className="defaults">
          <p className="hint">{login ? <>Usuário <strong>{login}</strong> e senha provisória prontos.</> : 'O usuário e a senha provisória são criados a partir do nome.'}</p>
          <button type="button" className="link" onClick={() => setCredentials(true)}><Pencil />Mudar</button>
        </div>
      ) : <div>
        <label>Usuário para entrar<input required minLength={3} maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="camila.souza" value={login} disabled={!person && !!saved}
          onChange={(event) => { setTypedLogin(true); setLogin(event.target.value); }} /></label>
        <p className="hint">{person && !isUsername(person.email) ? 'Esta pessoa entra com o e-mail.' : 'Pode ser um e-mail. O resumo diário de pendências, quando estiver ligado, só chega a quem entra com e-mail.'}</p>
      </div>}
      {!person && credentials && <TemporaryPassword value={password} onChange={setPassword} />}
      {person && !self && (
        <>
          <div>
            <Check checked={active} onChange={(on) => { setActive(on); if (on && professional) setPerforms(true); }}>Pode entrar no sistema</Check>
            {!active && <p className="hint">O acesso para na hora e o cadastro fica guardado. Bom para férias ou afastamento.</p>}
          </div>
          {!active && !!professional?.open && <HandOver from={professional} professionals={professionals} value={heir} onChange={setHeir} />}
          <div className="buttons">
            <button type="button" className="link" onClick={onPassword}><KeyRound />Trocar senha</button>
            <button type="button" className="link danger" onClick={onRemove}><Trash2 />Apagar pessoa</button>
          </div>
        </>
      )}
      {self && <p className="hint">Para trocar a sua senha, use “Conta”, no alto da página.</p>}
    </EditDialog>
  );
}

export function ResetPassword({ person, organizationId, onAccess, ...rest }: EditProps & { person: PersonSettings; onAccess: (access: Access) => void }) {
  const [password, setPassword] = useState(temporaryPassword);
  async function save() {
    await api('POST', '/api/settings/people/password', { id: person.id, password }, organizationId);
    onAccess({ name: person.name, login: loginOf(person.email), password, phone: person.phone, isNew: false });
  }
  return (
    <EditDialog {...rest} title="Trocar senha" action="Trocar senha" save={save}>
      <p>A senha atual de {person.name} deixa de valer, e os aparelhos em que essa conta está aberta precisam entrar de novo.</p>
      <TemporaryPassword value={password} onChange={setPassword} />
    </EditDialog>
  );
}

export function RemovePerson({ person, professionals, organizationId, ...rest }: PersonProps & { person: PersonSettings }) {
  const professional = professionalOf(person, professionals);
  const [heir, setHeir] = useState('');
  async function save() {
    await handOver(professional, heir, organizationId);
    await api('POST', '/api/settings/people/remove', { id: person.id }, organizationId);
  }
  return (
    <EditDialog {...rest} title={`Apagar ${person.name}?`} action="Apagar pessoa" danger save={save}>
      <p>A pessoa sai da equipe e não entra mais. Os exames e resultados dela continuam guardados, com o nome de quem fez.</p>
      <p>Não dá para desfazer. Se ela pode voltar, volte e desmarque “Pode entrar no sistema”.</p>
      {!!professional?.open && <HandOver from={professional} professionals={professionals} value={heir} onChange={setHeir} />}
    </EditDialog>
  );
}
