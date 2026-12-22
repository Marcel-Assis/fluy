import type { KnownCustomer, Organization, Panel, RegisterInput } from '@fluy/contracts/api';
import { normalizePhone } from '@fluy/contracts/phone';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf } from '../../api.ts';
import { longDate } from './format.ts';

interface Props {
  organization: Organization;
  panel: Panel;
  /** Unidade já filtrada no painel, se houver. */
  unitId: string;
  onSignedOut: () => void;
  onClose: () => void;
  onRegistered: (message: string) => void;
}

const another = 'another';

export function RegisterExam({ organization, panel, unitId, onSignedOut, onClose, onRegistered }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef({ body: '', key: '' });
  const [unit, setUnit] = useState(unitId || (organization.units.length === 1 ? organization.units[0]!.id : ''));
  const [phone, setPhone] = useState('');
  const [customers, setCustomers] = useState<KnownCustomer[]>();
  const [customerId, setCustomerId] = useState('');
  const [petId, setPetId] = useState('');
  const [petName, setPetName] = useState('');
  const [tutorName, setTutorName] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [responsible, setResponsible] = useState(() => {
    const mine = panel.professionals.find((item) => item.mine);
    return mine ? `professional:${mine.id}` : '';
  });
  const [performed, setPerformed] = useState(true);
  const [error, setError] = useState('');
  const [repeated, setRepeated] = useState(false);
  const [busy, setBusy] = useState(false);
  const validPhone = normalizePhone(phone);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    setCustomers(undefined);
    setCustomerId('');
    setPetId('');
    if (!validPhone) return;
    let current = true;
    api<KnownCustomer[]>('POST', '/api/exams/customers', { phone: validPhone }, organization.id).then((found) => {
      if (!current) return;
      setCustomers(found);
      setCustomerId(found.length === 1 ? found[0]!.id : found.length ? '' : another);
    }, (failure) => {
      if (!current) return;
      if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
      else setError(messageOf(failure));
    });
    return () => { current = false; };
  }, [validPhone, organization.id, onSignedOut]);
  // Qualquer mudança desfaz o aviso de exame repetido, para a confirmação valer só para o que foi avisado.
  useEffect(() => { setRepeated(false); setError(''); }, [phone, customerId, petId, petName, types]);

  const customer = customers?.find((item) => item.id === customerId);
  const typingPet = customerId === another || (customer && (petId === another || !customer.pets.length));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!unit) return setError('Escolha a unidade.');
    if (!validPhone) return setError('Confira o celular: DDD e 9 números.');
    if (!customers) return setError('Aguarde a busca pelo celular terminar.');
    if (!customerId) return setError('Escolha o tutor.');
    if (typingPet ? !petName.trim() : !petId) return setError('Escolha ou informe o pet.');
    if (!types.length) return setError('Escolha o tipo de exame.');
    if (!responsible) return setError('Escolha o responsável.');
    const [kind, id] = responsible.split(':') as [string, string];
    const input: RegisterInput = {
      unit_id: unit,
      phone: validPhone,
      ...(customer ? { customer_id: customer.id } : { new_customer: customers.length > 0, ...(tutorName.trim() && { customer_name: tutorName.trim() }) }),
      ...(typingPet ? { beneficiary_name: petName.trim() } : { beneficiary_id: petId }),
      type_ids: types,
      ...(kind === 'professional' ? { professional_id: id } : { laboratory_id: id }),
      performed,
      ...(repeated && { confirm_repeated: true }),
    };
    // A mesma chave acompanha as novas tentativas do mesmo envio, para a falta de internet não duplicar o exame.
    const body = JSON.stringify(input);
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      const result = await api<{ exams: { due_on: string | null }[] }>('POST', '/api/exams', { key: request.current.key, ...input }, organization.id);
      const pet = typingPet ? petName.trim() : customer!.pets.find((item) => item.id === petId)!.name;
      const due = result.exams.map((exam) => exam.due_on).filter((day) => day !== null).sort()[0];
      onRegistered(`${result.exams.length > 1 ? `${result.exams.length} exames registrados` : 'Exame registrado'} para ${pet}.${due ? ` Primeiro prazo: ${longDate(due)}.` : ''}`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'signed_out') return onSignedOut();
      if (failure instanceof ApiError && failure.code === 'repeated_exam') setRepeated(true);
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="register" aria-labelledby="register-title" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <button type="button" className="link" onClick={() => dialog.current?.close()}>Cancelar</button>
        <h1 id="register-title">Registrar exame</h1>
        {organization.units.length > 1 && (
          <label>Unidade
            <select value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option value="">Escolha</option>
              {organization.units.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        <label>Celular do tutor
          <input type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 90000-0000" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        <div role="status" className="hint">
          {customers?.length === 0 && 'Celular novo. O tutor será cadastrado.'}
          {customers?.length === 1 && `${customers[0]!.name ?? 'Tutor sem nome'}, já com cadastro.`}
          {customers && customers.length > 1 && 'Mais de um tutor usa este celular.'}
        </div>
        {customers && customers.length > 0 && (
          <fieldset><legend>Tutor</legend>
            <div className="chips">
              {customers.map((item) => <button key={item.id} type="button" aria-pressed={customerId === item.id} onClick={() => { setCustomerId(item.id); setPetId(''); }}>{item.name ?? `Sem nome (${item.pets.map((pet) => pet.name).join(', ') || 'sem pets'})`}</button>)}
              <button type="button" aria-pressed={customerId === another} onClick={() => { setCustomerId(another); setPetId(''); }}>Outro tutor</button>
            </div>
          </fieldset>
        )}
        {customer && customer.pets.length > 0 && (
          <fieldset><legend>Pet</legend>
            <div className="chips">
              {customer.pets.map((pet) => <button key={pet.id} type="button" aria-pressed={petId === pet.id} onClick={() => setPetId(pet.id)}>{pet.name}</button>)}
              <button type="button" aria-pressed={petId === another} onClick={() => setPetId(another)}>Outro pet</button>
            </div>
          </fieldset>
        )}
        {typingPet && <label>Nome do pet<input value={petName} maxLength={80} autoComplete="off" onChange={(event) => setPetName(event.target.value)} /></label>}
        {customerId === another && <label>Nome do tutor, se souber<input value={tutorName} maxLength={120} autoComplete="off" onChange={(event) => setTutorName(event.target.value)} /></label>}
        <fieldset><legend>Exame</legend>
          {panel.types.length ? (
            <div className="chips">
              {panel.types.map((type) => <button key={type.id} type="button" aria-pressed={types.includes(type.id)} onClick={() => setTypes(types.includes(type.id) ? types.filter((id) => id !== type.id) : [...types, type.id])}>{type.name}</button>)}
            </div>
          ) : <p>Nenhum tipo de exame cadastrado.</p>}
        </fieldset>
        <label>Responsável
          <select value={responsible} onChange={(event) => setResponsible(event.target.value)}>
            <option value="">Escolha</option>
            {panel.professionals.map((item) => <option key={item.id} value={`professional:${item.id}`}>{item.name}</option>)}
            {panel.laboratories.map((item) => <option key={item.id} value={`laboratory:${item.id}`}>{item.name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={performed} onChange={(event) => setPerformed(event.target.checked)} />O exame já foi feito. O prazo começa a contar hoje.</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary large" disabled={busy}>{busy ? 'Registrando' : repeated ? 'Registrar mesmo assim' : 'Registrar exame'}</button>
      </form>
    </dialog>
  );
}
