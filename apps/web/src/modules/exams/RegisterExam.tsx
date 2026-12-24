import type { ExamCategory, KnownCustomer, Organization, Panel, RegisterInput } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { CalendarDays, Check, ChevronLeft, CircleCheck, Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { Dialog } from '../../Dialog.tsx';
import { useFields } from '../../fields.tsx';
import { PhoneInput } from '../../PhoneInput.tsx';
import { remember, remembered } from '../../remember.ts';
import { byCategory, searchTypes } from './categories.ts';
import { longDate } from './format.ts';

interface Props {
  organization: Organization;
  panel: Panel;
  /** Unidade já filtrada no painel, se houver. */
  unitId: string;
  onSignedOut: () => void;
  onClose: () => void;
  onRegistered: (message: string, examId: string) => void;
}

const another = 'another';
const fewTypes = 8;
const frequentTypes = 6;
const fewPeople = 6;

interface Person { key: string; name: string }

/** Com muitos tipos: os mais usados, a busca e as categorias. Escolhido um exame, a lista se fecha até a pessoa pedir outro. */
function TypeChoice({ types, chosen, onChange }: { types: Panel['types']; chosen: string[]; onChange: (chosen: string[]) => void }) {
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<ExamCategory>();
  const [adding, setAdding] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const many = types.length > fewTypes;
  const used = types.filter((type) => type.uses).sort((a, b) => b.uses - a.uses).slice(0, frequentTypes);
  const groups = byCategory(types);
  const open = groups.find((item) => item.id === category);
  const wanted = !!term.trim();
  const listed = !many ? types : wanted ? searchTypes(types, term).slice(0, fewTypes) : open ? open.items : used;
  const closed = many && chosen.length > 0 && !adding;
  // O botão tocado some quando a lista se fecha ou se abre; o foco segue para o que ficou no lugar.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (closed ? more : list).current?.focus();
  }, [closed, chosen]);
  const toggle = (id: string) => {
    const removing = chosen.includes(id);
    onChange(removing ? chosen.filter((item) => item !== id) : [...chosen, id]);
    setTerm('');
    if (!many || (removing && !closed)) return;
    moved.current = true;
    setAdding(false);
    setCategory(undefined);
  };
  const show = (next?: ExamCategory) => { setCategory(next); list.current?.focus(); };
  const chip = (type: Panel['types'][number]) => {
    const on = chosen.includes(type.id);
    return <button key={type.id} type="button" aria-pressed={on} onClick={() => toggle(type.id)}>{on && <Check />}{type.name}</button>;
  };
  if (!many) return <div className="chips">{types.map(chip)}</div>;
  if (closed) {
    return (
      <div className="chips" role="group" aria-label="Exames escolhidos">
        {types.filter((type) => chosen.includes(type.id)).map((type) => <button key={type.id} type="button" aria-pressed aria-label={`Tirar ${type.name}`} onClick={() => toggle(type.id)}>{type.name}<X /></button>)}
        <button ref={more} type="button" className="add" onClick={() => { moved.current = true; setAdding(true); }}><Plus />Adicionar outro exame</button>
      </div>
    );
  }
  const apart = types.filter((type) => chosen.includes(type.id) && !listed.includes(type));
  return (
    <>
      {apart.length > 0 && <div className="chips" role="group" aria-label="Exames escolhidos">{apart.map(chip)}</div>}
      <span className="with-icon"><Search /><input type="search" autoComplete="off" aria-label="Buscar exame" placeholder="Buscar. Ex.: hemograma, raio x" value={term} onChange={(event) => setTerm(event.target.value)}
        // Enter escolhe o único encontrado, em vez de enviar o formulário.
        onKeyDown={(event) => { if (event.key !== 'Enter') return; event.preventDefault(); if (wanted && listed.length === 1 && !chosen.includes(listed[0]!.id)) toggle(listed[0]!.id); }} /></span>
      <div ref={list} className="stack" tabIndex={-1}>
        {!wanted && open && <div className="type-head"><strong><open.icon />{open.name}</strong><button type="button" className="link" onClick={() => show()}><ChevronLeft />Voltar</button></div>}
        {!wanted && !open && used.length > 0 && <p className="hint">Mais usados</p>}
        {listed.length > 0 && <div className="chips">{listed.map(chip)}</div>}
        {wanted && !listed.length && <p className="hint" role="status">Nenhum exame com este nome. Tente outra palavra ou apague a busca para ver as categorias.</p>}
        {!wanted && !open && (
          <>
            <p className="hint">{used.length ? 'Todos os exames' : 'Escolha uma categoria'}</p>
            <div className="types">{groups.map(({ id, name, icon: Icon }) => <button key={id} type="button" onClick={() => show(id)}><Icon />{name}</button>)}</div>
          </>
        )}
      </div>
    </>
  );
}

/** Quem fez ou vai enviar: botões para poucos nomes, lista para muitos. */
function PersonChoice({ label, people, value, onChange, mark, note }: { label: string; people: Person[]; value: string; onChange: (key: string) => void; mark: object; note: ReactNode }) {
  if (people.length > fewPeople) {
    return (
      <label>{label}
        <select {...mark} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Escolha</option>
          {people.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
        </select>
        {note}
      </label>
    );
  }
  return (
    <fieldset {...mark}><legend>{label}</legend>
      <div className="chips">{people.map((item) => <button key={item.key} type="button" aria-pressed={value === item.key} onClick={() => onChange(item.key)}>{value === item.key && <Check />}{item.name}</button>)}</div>
      {note}
    </fieldset>
  );
}

export function RegisterExam({ organization, panel, unitId, onSignedOut, onClose, onRegistered }: Props) {
  const request = useRef({ body: '', key: '' });
  const [unit, setUnit] = useState(() => {
    const last = remembered(`unit.${organization.id}`);
    return unitId || (organization.units.length === 1 ? organization.units[0] : organization.units.find((item) => item.id === last))?.id || '';
  });
  const [phone, setPhone] = useState('');
  const [customers, setCustomers] = useState<KnownCustomer[]>();
  const [customerId, setCustomerId] = useState('');
  const [petId, setPetId] = useState('');
  const [petName, setPetName] = useState('');
  const [cpf, setCpf] = useState('');
  const [withoutCpf, setWithoutCpf] = useState(false);
  /** Cadastros com o CPF digitado e outro WhatsApp. */
  const [sameCpf, setSameCpf] = useState<{ cpf: string; found: KnownCustomer[] }>();
  const [types, setTypes] = useState<string[]>(() => (panel.types.length === 1 ? [panel.types[0]!.id] : []));
  const people: Person[] = [...panel.professionals.map((item) => ({ key: `professional:${item.id}`, name: item.name })), ...panel.laboratories.map((item) => ({ key: `laboratory:${item.id}`, name: item.name }))];
  const [responsible, setResponsible] = useState(() => {
    const mine = panel.professionals.find((item) => item.mine);
    return mine ? `professional:${mine.id}` : people.length === 1 ? people[0]!.key : '';
  });
  const [otherSender, setOtherSender] = useState(false);
  const [sender, setSender] = useState('');
  const [performed, setPerformed] = useState(true);
  const [performedOn, setPerformedOn] = useState(panel.today);
  const [scheduledOn, setScheduledOn] = useState('');
  // O que já vem preenchido fica resumido em uma linha.
  const [askUnit] = useState(!unit);
  const [askResponsible] = useState(!responsible);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [repeated, setRepeated] = useState(false);
  const [busy, setBusy] = useState(false);
  const validPhone = normalizePhone(phone);

  const searched = useRef('');
  useEffect(() => {
    // Ao entrar de novo, a mesma busca se repete sem perder o tutor e o pet escolhidos.
    const key = `${unit}:${validPhone}`;
    if (searched.current !== key) {
      searched.current = key;
      setCustomers(undefined);
      setCustomerId('');
      setPetId('');
    }
    if (!validPhone || !unit) return;
    let current = true;
    api<KnownCustomer[]>('POST', '/api/exams/customers', { phone: validPhone, unit_id: unit }, organization.id).then((found) => {
      if (!current) return;
      setCustomers(found);
      setCustomerId((now) => (found.some((item) => item.id === now) ? now : found.length === 1 ? found[0]!.id : ''));
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [validPhone, unit, organization, onSignedOut]);
  // Qualquer mudança desfaz o aviso de exame repetido, para a confirmação valer só para o que foi avisado.
  useEffect(() => { setRepeated(false); setError(''); }, [phone, customerId, petId, petName, types, performed, performedOn, scheduledOn]);

  const customer = customers?.find((item) => item.id === customerId);
  const typingPet = customers?.length === 0 || (customer && (petId === another || !customer.pets.length));

  const askCpf = customers?.length === 0 || (customer && !customer.has_document);
  const validCpf = askCpf ? normalizeCpf(cpf) : null;
  // Celular novo com CPF conhecido: é o mesmo tutor, com outro número.
  const searchCpf = customers?.length === 0 ? validCpf : null;
  useEffect(() => {
    setSameCpf(undefined);
    if (!searchCpf || !unit) return;
    let current = true;
    api<KnownCustomer[]>('POST', '/api/exams/customers', { document: searchCpf, unit_id: unit }, organization.id).then((found) => {
      if (current) setSameCpf({ cpf: searchCpf, found });
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      setSameCpf({ cpf: searchCpf, found: [] });
      setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [searchCpf, unit, organization, onSignedOut]);

  async function changePhone(id: string) {
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/customers/phone', { id, phone: validPhone }, organization.id);
      const found = await api<KnownCustomer[]>('POST', '/api/exams/customers', { phone: validPhone, unit_id: unit }, organization.id);
      setCustomers(found);
      setCustomerId(id);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    }
    setBusy(false);
  }

  const separateSender = performed && otherSender;
  const { form, refuse, mark, note } = useFields({
    unit: !unit && 'Escolha a unidade.',
    phone: !validPhone ? 'Confira o celular: DDD e 9 números.' : !!unit && !customers && 'Aguarde a busca pelo celular terminar.',
    customer: !!customers?.length && !customer && 'Escolha o cadastro do tutor.',
    cpf: !!askCpf && (cpf ? (!validCpf ? 'Confira o CPF: um dos números não bate.'
      : !!searchCpf && (sameCpf?.cpf !== searchCpf ? 'Aguarde a busca pelo CPF terminar.' : !!sameCpf.found.length && 'Escolha o que fazer com o cadastro encontrado.'))
      : !withoutCpf && 'Informe o CPF. Sem ele, o tutor não consegue entrar no site.'),
    pet: !!customers && (typingPet ? !petName.trim() && 'Informe o nome do pet.' : !!customer && !petId && 'Escolha o pet.'),
    types: !types.length && 'Escolha o tipo de exame.',
    day: performed && (!performedOn ? 'Informe a data do exame.' : performedOn > panel.today && 'A data do exame não pode ser no futuro.'),
    scheduled: !performed && (!scheduledOn || scheduledOn < panel.today) && 'Informe a data marcada, de hoje em diante.',
    responsible: !responsible && (performed ? 'Escolha quem fez o exame.' : 'Escolha quem vai cuidar do exame.'),
    sender: separateSender && !sender && 'Escolha quem vai enviar o resultado.',
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (refuse() || !validPhone) return;
    const [kind, id] = (separateSender ? sender : responsible).split(':') as [string, string];
    const [performerKind, performerId] = responsible.split(':') as [string, string];
    const input: RegisterInput = {
      unit_id: unit,
      phone: validPhone,
      ...(customer && { customer_id: customer.id }),
      ...(validCpf && { document: validCpf }),
      ...(typingPet ? { beneficiary_name: petName.trim() } : { beneficiary_id: petId }),
      type_ids: types,
      ...(kind === 'professional' ? { professional_id: id } : { laboratory_id: id }),
      ...(separateSender && (performerKind === 'professional' ? { performer_professional_id: performerId } : { performer_laboratory_id: performerId })),
      performed_on: performed ? performedOn : null,
      ...(!performed && { scheduled_on: scheduledOn }),
      ...(repeated && { confirm_repeated: true }),
    };
    // A mesma chave acompanha as novas tentativas do mesmo envio, para a falta de internet não duplicar o exame.
    const body = JSON.stringify(input);
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      const result = await api<{ exams: { id: string; due_on: string | null }[] }>('POST', '/api/exams', { key: request.current.key, ...input }, organization.id);
      const pet = typingPet ? petName.trim() : customer!.pets.find((item) => item.id === petId)!.name;
      const due = result.exams.map((exam) => exam.due_on).filter((day) => day !== null).sort()[0];
      remember(`unit.${organization.id}`, unit);
      onRegistered(`${result.exams.length > 1 ? `${result.exams.length} exames registrados` : 'Exame registrado'} para ${pet}.${due ? ` ${result.exams.length > 1 ? 'Primeiro prazo' : 'Prazo'}: ${longDate(due)}.` : ''}`, result.exams[0]!.id);
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      if (failure instanceof ApiError && failure.code === 'repeated_exam') setRepeated(true);
      setError(messageOf(failure));
    }
  }

  return (
    <Dialog title="Registrar exame" dirty={!!(phone || petName || cpf || (types.length && panel.types.length > 1) || otherSender || !performed)} busy={busy} question="Descartar este registro?" onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate>
        {organization.units.length > 1 && (askUnit || more) && (
          <label>Unidade
            <select {...mark('unit')} value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option value="">Escolha</option>
              {organization.units.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {note('unit')}
          </label>
        )}
        <label>WhatsApp do tutor
          <PhoneInput {...mark('phone')} autoComplete="off" value={phone} onChange={setPhone} />
          {note('phone')}
        </label>
        <div role="status" className="hint found">
          {customers?.length === 0 && 'Primeiro exame deste celular.'}
          {customers?.length === 1 && (customers[0]!.name ? `${customers[0]!.name}, já com cadastro.` : 'Celular já cadastrado.')}
          {customers && customers.length > 1 && 'Há mais de um cadastro com este celular.'}
        </div>
        {customers && customers.length > 1 && (
          <fieldset {...mark('customer')}><legend>Cadastro</legend>
            <div className="chips">
              {customers.map((item) => <button key={item.id} type="button" aria-pressed={customerId === item.id} onClick={() => { setCustomerId(item.id); setPetId(''); }}>{item.name ?? (item.pets.map((pet) => pet.name).join(', ') || 'Sem pets')}</button>)}
            </div>
            {note('customer')}
          </fieldset>
        )}
        {askCpf && (
          <>
            <label>CPF do tutor
              <input {...mark('cpf')} inputMode="numeric" placeholder="000.000.000-00" autoComplete="off" value={cpf} onChange={(event) => { setCpf(formatCpf(event.target.value)); setWithoutCpf(false); }} />
              <span className="hint">O tutor usa no primeiro acesso ao site.</span>
              {note('cpf')}
            </label>
            {!cpf && (withoutCpf || note('cpf')) && <label className="check"><input type="checkbox" checked={withoutCpf} onChange={(event) => setWithoutCpf(event.target.checked)} />Registrar sem o CPF desta vez</label>}
            {!!searchCpf && sameCpf?.cpf === searchCpf && sameCpf.found.map((item) => (
              <div key={item.id} className="same-cpf" role="status">
                <p>Este CPF já é {!item.name && item.pets.length ? 'do tutor de' : 'de'} <strong>{item.name ?? (item.pets.map((pet) => pet.name).join(', ') || 'outro cadastro')}</strong>, com o WhatsApp <strong>{formatPhone(item.phone)}</strong>.</p>
                <button type="button" className="secondary" disabled={busy} onClick={() => setPhone(formatPhone(item.phone))}>Usar este WhatsApp</button>
                {organization.permissions.includes('core.customers')
                  ? <button type="button" className="secondary" disabled={busy} onClick={() => changePhone(item.id)}>Trocar para {formatPhone(validPhone!)}</button>
                  : <p className="hint">Se o tutor trocou de número, peça à recepção para corrigir.</p>}
              </div>
            ))}
          </>
        )}
        {customer && customer.pets.length > 0 && (
          <fieldset {...(!typingPet && mark('pet'))}><legend>Pet</legend>
            <div className="chips">
              {customer.pets.map((pet) => <button key={pet.id} type="button" aria-pressed={petId === pet.id} onClick={() => setPetId(pet.id)}>{pet.name}</button>)}
              <button type="button" aria-pressed={petId === another} onClick={() => setPetId(another)}>Outro pet</button>
            </div>
            {!typingPet && note('pet')}
          </fieldset>
        )}
        {typingPet && <label>Nome do pet<input {...mark('pet')} value={petName} maxLength={80} autoComplete="off" onChange={(event) => setPetName(event.target.value)} />{note('pet')}</label>}
        <fieldset {...mark('types')}><legend>Exame</legend>
          {panel.types.length ? (
            <TypeChoice types={panel.types} chosen={types} onChange={setTypes} />
          ) : <p>Nenhum tipo de exame cadastrado. {organization.permissions.includes('core.manage') ? 'Inclua o primeiro em Configurações, Tipos de exame.' : 'Peça a quem administra a clínica.'}</p>}
          {note('types')}
        </fieldset>
        <fieldset><legend>O exame já foi feito?</legend>
          <div className="chips">
            <button type="button" aria-pressed={performed} onClick={() => setPerformed(true)}><CircleCheck />Já foi feito</button>
            <button type="button" aria-pressed={!performed} onClick={() => setPerformed(false)}><CalendarDays />Ainda vai ser feito</button>
          </div>
        </fieldset>
        {!performed && <label>Data marcada<input {...mark('scheduled')} type="date" value={scheduledOn} min={panel.today} onChange={(event) => setScheduledOn(event.target.value)} />{note('scheduled')}</label>}
        {more && performed && <label>Data do exame<input {...mark('day')} type="date" value={performedOn} max={panel.today} onChange={(event) => setPerformedOn(event.target.value)} />{note('day')}</label>}
        {(askResponsible || more) && (
          <PersonChoice label={performed ? 'Quem fez o exame' : 'Quem vai cuidar do exame'} people={people} value={responsible} onChange={setResponsible} mark={mark('responsible')} note={note('responsible')} />
        )}
        {more && performed && <label className="check"><input type="checkbox" checked={otherSender} onChange={(event) => setOtherSender(event.target.checked)} />Outra pessoa vai enviar o resultado</label>}
        {performed && otherSender && (
          <PersonChoice label="Quem vai enviar o resultado" people={people} value={sender} onChange={setSender} mark={mark('sender')} note={note('sender')} />
        )}
        {!more && (performed || !askResponsible) && (
          <div className="defaults">
            <p className="hint">{[performed ? 'Feito hoje' : 'Responsável:', !askResponsible && `${performed ? 'por ' : ''}${people.find((item) => item.key === responsible)?.name}`].filter(Boolean).join(' ')}{!askUnit && organization.units.length > 1 && `, ${organization.units.find((item) => item.id === unit)?.name}`}.</p>
            <button type="button" className="link" onClick={() => setMore(true)}>Mudar</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary large" disabled={busy}>{busy ? 'Registrando' : repeated ? 'Registrar mesmo assim' : 'Registrar exame'}</button>
      </form>
    </Dialog>
  );
}
