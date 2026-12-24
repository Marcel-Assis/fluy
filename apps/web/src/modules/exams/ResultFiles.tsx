import { Check, FileText, ImagePlus, Plus, RefreshCw, Trash2, Undo2, X, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';

const megabytes = (size: number) => `${Math.max(size / 1024 / 1024, 0.1).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
type Marks = Pick<ComponentProps<'input'>, 'aria-invalid'>;

/** O que acontece com cada arquivo, sempre com ícone e palavra. */
const states = { stay: ['Fica', Check], out: ['Sai', X], swap: ['Será trocado', RefreshCw], new: ['Novo', Plus], newImage: ['Nova', Plus] } satisfies Record<string, [string, LucideIcon]>;
type State = keyof typeof states;
function Badge({ state }: { state: State }) {
  const [label, Icon] = states[state];
  return <em><Icon />{label}</em>;
}

/** Endereço do arquivo só enquanto ele está na tela. */
function useAddress(file: File): string {
  const [address, setAddress] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setAddress(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return address;
}

/** Botão que abre a escolha de arquivos. O nome do campo é lido por leitor de tela. */
function Pick({ name, className, children, onPick, marks, ...input }: { name: string; className: string; children: ReactNode; onPick: (files: File[]) => void; marks?: Marks } & Pick<ComponentProps<'input'>, 'accept' | 'multiple'>) {
  return (
    <label className={`button pick ${className}`}>
      <input {...input} {...marks} type="file" aria-label={name} onChange={(event) => {
        const files = [...event.target.files ?? []];
        // Limpa o campo para o mesmo arquivo poder ser escolhido de novo depois de tirado.
        event.target.value = '';
        if (files.length) onPick(files);
      }} />
      {children}
    </label>
  );
}

function Row({ title, detail, state, gone = false, children }: { title: string; detail: ReactNode; state?: State; gone?: boolean; children?: ReactNode }) {
  return (
    <div className={`file ${gone ? 'gone' : ''}`}>
      <FileText />
      <div><strong>{title}</strong><span>{detail}</span></div>
      {state && <Badge state={state} />}
      {children}
    </div>
  );
}

function NewReport({ file, replacing, onDrop }: { file: File; replacing: boolean; onDrop: () => void }) {
  const address = useAddress(file);
  return (
    <Row title={file.name} state={replacing ? 'new' : undefined} detail={<>{megabytes(file.size)}. <a href={address} target="_blank" rel="noreferrer">Abrir para conferir</a></>}>
      <button type="button" className="link" aria-label={`Tirar ${file.name}`} onClick={onDrop}><Trash2 />Tirar</button>
    </Row>
  );
}

/** O laudo que está no ar, se houver, e o que vai entrar no lugar dele. */
export function ReportFile({ current, file, kept, onFile, onKeep, marks, note }: {
  /** Laudo no ar: `address` fica vazio enquanto carrega. */
  current?: { address: string; sentOn: string }; file: File | undefined; kept: boolean; onFile: (file: File | undefined) => void; onKeep: (kept: boolean) => void; marks: Marks; note: ReactNode;
}) {
  const pick = (className: string, children: ReactNode) => <Pick name="Laudo ou resultado em PDF" className={className} accept="application/pdf,.pdf" marks={marks} onPick={([chosen]) => onFile(chosen)}>{children}</Pick>;
  const stays = kept && !file;
  return (
    <fieldset className="files"><legend>Laudo ou resultado em PDF</legend>
      {current && (
        <Row title="Laudo atual" gone={!stays} state={stays ? 'stay' : file ? 'swap' : 'out'}
          detail={<>Enviado em {current.sentOn}. {current.address && <a href={current.address} target="_blank" rel="noreferrer">Abrir</a>}</>}>
          {stays && <button type="button" className="link" aria-label="Tirar o laudo atual" onClick={() => onKeep(false)}><Trash2 />Tirar</button>}
          {!kept && !file && <button type="button" className="link" aria-label="Manter o laudo atual" onClick={() => onKeep(true)}><Undo2 />Desfazer</button>}
        </Row>
      )}
      {file && <NewReport file={file} replacing={!!current} onDrop={() => onFile(undefined)} />}
      {pick('secondary', file || current ? <><RefreshCw />{file ? 'Escolher outro PDF' : 'Trocar o laudo'}</> : <><Plus />Escolher PDF</>)}
      {note}
    </fieldset>
  );
}

function NewImage({ file, state, onDrop }: { file: File; state?: State; onDrop: () => void }) {
  const address = useAddress(file);
  return <Picture address={address} name={file.name} state={state} action={`Tirar ${file.name}`} onAct={onDrop} />;
}
function Picture({ address, name, state, gone = false, action, onAct }: { address: string; name: string; state?: State; gone?: boolean; action: string; onAct: () => void }) {
  return (
    <li className={gone ? 'gone' : ''}>
      {address ? <a href={address} target="_blank" rel="noreferrer"><img src={address} alt={name} /></a> : <span className="loading">Carregando</span>}
      {state && <Badge state={state} />}
      <button type="button" className="link" aria-label={action} onClick={onAct}>{gone ? <><Undo2 />Desfazer</> : <><Trash2 />Tirar</>}</button>
    </li>
  );
}

/** As imagens no ar, com o que fica e o que sai, e as que vão entrar. */
export function ImageFiles({ current, addresses, removed, files, onRemoved, onFiles, marks, note }: {
  current: readonly string[]; addresses: string[]; removed: string[]; files: File[]; onRemoved: (removed: string[]) => void; onFiles: (files: File[]) => void; marks: Marks; note: ReactNode;
}) {
  return (
    <fieldset className="files"><legend>Imagens</legend>
      {current.length + files.length > 0 && (
        <ul className="images">
          {current.map((id, index) => {
            const gone = removed.includes(id);
            return <Picture key={id} address={addresses[index] ?? ''} name={`Imagem ${index + 1} de ${current.length}, já enviada`} state={gone ? 'out' : 'stay'} gone={gone}
              action={`${gone ? 'Manter' : 'Tirar'} a imagem ${index + 1}`} onAct={() => onRemoved(gone ? removed.filter((item) => item !== id) : [...removed, id])} />;
          })}
          {files.map((file, index) => <NewImage key={`${file.name}:${file.lastModified}:${index}`} file={file} state={current.length ? 'newImage' : undefined} onDrop={() => onFiles(files.filter((item) => item !== file))} />)}
        </ul>
      )}
      <Pick name="Imagens" className="secondary" accept="image/jpeg,image/png,image/webp" multiple marks={marks} onPick={(chosen) => onFiles([...files, ...chosen])}><ImagePlus />Adicionar imagens</Pick>
      {note}
    </fieldset>
  );
}
