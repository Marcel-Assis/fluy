import type { CustomerFile, Organization } from '@fluy/contracts/api';
import { formatCpf, normalizeCpf } from '@fluy/contracts/document';
import { formatPhone, normalizePhone } from '@fluy/contracts/phone';
import { useState } from 'react';
import { api } from '../../api.ts';
import { EditDialog } from '../../EditDialog.tsx';
import { PhoneInput } from '../../PhoneInput.tsx';

/** Nome, WhatsApp e CPF do tutor em um formulário só. Vai ao servidor apenas o que mudou. */
export function CustomerEdit({ organization, file, onSignedOut, onClose, onSaved }: {
  organization: Organization; file: CustomerFile; onSignedOut: () => void; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(file.name ?? '');
  const [phone, setPhone] = useState(formatPhone(file.phone));
  const [cpf, setCpf] = useState('');
  // Se um passo falhar, tentar de novo continua de onde parou.
  const [saved, setSaved] = useState({ name: file.name ?? '', version: file.version, document: '' });

  async function save() {
    const number = normalizePhone(phone), document = cpf && normalizeCpf(cpf), newName = name.trim();
    if (!number) throw new Error('Confira o celular: DDD e 9 números.');
    if (document === null) throw new Error('Confira o CPF: um dos números não bate.');
    if (document && document !== saved.document) {
      await api('POST', '/api/customers/document', { id: file.id, document }, organization.id);
      setSaved((before) => ({ ...before, document }));
    }
    if (newName !== saved.name) {
      const { version } = await api<{ version: number }>('POST', '/api/exams/customer/name', { id: file.id, version: saved.version, name: newName }, organization.id);
      setSaved((before) => ({ ...before, name: newName, version }));
    }
    // Por último, porque também muda a versão do cadastro.
    if (number !== file.phone) await api('POST', '/api/customers/phone', { id: file.id, phone: number }, organization.id);
  }
  const partial = !!saved.document || saved.version !== file.version;
  return (
    <EditDialog title="Corrigir dados do tutor" onSignedOut={onSignedOut} onClose={partial ? onSaved : onClose} onSaved={onSaved} save={save}>
      <label>Nome<input required={!!file.name} maxLength={120} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>WhatsApp<PhoneInput required autoComplete="off" value={phone} onChange={setPhone} /></label>
      <label>CPF<input inputMode="numeric" placeholder="000.000.000-00" autoComplete="off" value={cpf} onChange={(event) => setCpf(formatCpf(event.target.value))} />
        <span className="hint">{file.hasDocument ? 'Já cadastrado. Preencha só para trocar.' : 'O tutor usa o CPF no primeiro acesso ao site.'}</span></label>
      <p className="hint">Se o WhatsApp ou o CPF mudar, os acessos abertos param de funcionar.{file.hasPassword && ' Com um CPF novo, a senha dele também.'}</p>
    </EditDialog>
  );
}
