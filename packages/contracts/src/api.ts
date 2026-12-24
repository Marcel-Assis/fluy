import type { ExamStage } from './exams.ts';

/** Formatos trocados entre a interface e a API. */
export interface Organization { id: string; name: string; brandColor: string | null; person: string; units: Option[]; permissions: string[] }
export interface Session {
  user: string;
  /** Usuário ou e-mail com que a pessoa entra. */
  login: string;
  /** A senha ainda é a provisória: nada mais funciona até a pessoa criar a dela. */
  mustChangePassword: boolean;
  organizations: Organization[];
}

export interface PanelExam {
  id: string; version: number; unitId: string; unit: string; pet: string; customerId: string; tutor: string | null; phone: string; type: string;
  typeId: string;
  /** "professional:id" ou "laboratory:id". */
  responsibleKey: string;
  responsible: string; mine: boolean; stage: ExamStage; scheduledOn: string | null; performedOn: string | null; performer: string | null; dueOn: string | null;
  /** Pet, para reconhecer os outros exames dele. */
  petId: string;
  /** Anotação da equipe, que o tutor não vê. */
  note: string | null;
  /** Quem passou o exame para a pessoa, quando ainda falta enviar. */
  handedBy: string | null;
  /** `reportId` identifica o resultado, que pode ter só imagens: `hasReport` diz se há laudo, e `reportPending`, se ele ainda é esperado. */
  hasReport: boolean; reportPending: boolean; message: string | null;
  reportId: string | null; publishedAt: string | null; imageIds: string[];
  /** Quando a equipe confirmou o aviso e quando o tutor abriu a página depois da publicação. */
  notifiedAt: string | null; seenAt: string | null;
}
export interface Option { id: string; name: string }
export interface Panel {
  /** Data de hoje no fuso da empresa. */
  today: string;
  exams: PanelExam[];
  /** `uses`: registros dos últimos 180 dias que a pessoa pode ver. `images`: ela já viu resultado deste tipo com imagens. */
  types: (Option & { uses: number; images: boolean; businessDays: boolean; category: ExamCategory; also: string })[];
  /** Dias sem expediente a partir de hoje, para sugerir prazos. */
  holidays: string[];
  professionals: (Option & { mine: boolean })[];
  laboratories: Option[];
}
/** Busca em todas as situações. `more` avisa que há exames além dos mostrados. */
export interface ExamSearch { exams: PanelExam[]; more: boolean }
/** Conversa com o tutor sobre um exame, ou cobrança (`chased`) a quem precisa enviar o resultado. */
export interface ExamContact {
  id: string; examId: string; kind: 'notified' | 'spoke' | 'no_answer' | 'chased'; note: string | null;
  /** Dia combinado para falar de novo. */
  followUpOn: string | null;
  by: string; at: string;
}
/** `lastContact` é o do tutor, sobre qualquer exame dele; `lastChase`, a última cobrança deste exame. */
export interface ReceptionExam extends PanelExam { lastContact: ExamContact | null; lastChase: ExamContact | null }
/** `phones`: WhatsApp de quem deve resultado, por `responsibleKey`. Só vem para quem cobra. */
export interface Reception { today: string; exams: ReceptionExam[]; phones: Record<string, string> }
/** Ficha do tutor. `contacts` vem do mais novo para o mais antigo. */
export interface CustomerFile { id: string; version: number; name: string | null; phone: string; hasDocument: boolean; hasPassword: boolean; today: string; exams: PanelExam[]; contacts: ExamContact[] }

/** Cópia dos dados de um tutor, para entregar a ele. O CPF vem mascarado. */
export interface CustomerData {
  organization: string; exportedAt: string; name: string | null; phone: string; document: string | null; createdAt: string; pets: string[];
  exams: { pet: string; type: string; unit: string; stage: ExamStage; responsible: string; performedOn: string | null; dueOn: string | null; publishedAt: string | null; message: string | null; hasReport: boolean; images: number }[];
  contacts: { kind: ExamContact['kind']; note: string | null; at: string }[];
  /** Quando alguém entrou na página do tutor. */
  entries: string[];
}

export interface KnownCustomer { id: string; name: string | null; phone: string; pets: Option[]; has_document: boolean }

export interface RegisterInput {
  unit_id: string;
  phone: string;
  /** CPF do tutor, que ele usa para entrar no site. Só é gravado se ele ainda não tiver um. */
  document?: string;
  customer_id?: string;
  new_customer?: boolean;
  customer_name?: string;
  beneficiary_id?: string;
  beneficiary_name?: string;
  type_ids: string[];
  professional_id?: string;
  laboratory_id?: string;
  /** Quem fez, se não for o responsável por enviar o resultado. */
  performer_professional_id?: string;
  performer_laboratory_id?: string;
  /** AAAA-MM-DD, ou nulo se ainda não foi feito. */
  performed_on: string | null;
  /** Dia combinado, quando ainda não foi feito. */
  scheduled_on?: string;
  confirm_repeated?: boolean;
}
export type ExamCommand =
  | { kind: 'perform' | 'schedule'; date: string }
  | { kind: 'reschedule'; date: string; note?: string }
  | { kind: 'assign'; professional_id?: string; laboratory_id?: string; note?: string }
  | { kind: 'note'; note: string }
  | { kind: 'correct'; reason: string; pet?: string; type_id?: string; date?: string }
  | { kind: 'cancel'; reason: string };

/** Um acontecimento do exame. `note` só vem quando a anotação mudou. */
export interface ExamEvent { action: string; at: string; person: string; reason: string | null; note: string | null; due_on: string | null; pending: boolean }

export interface PortalExam {
  /** Falso quando o resultado tem só imagens; `report_pending` diz se o laudo ainda vem. */
  has_report: boolean; report_pending: boolean;
  /** Recado de quem enviou o resultado. */
  message: string | null;
  id: string; pet: string; unit: string; unit_phone: string | null; type: string; stage: Exclude<ExamStage, 'cancelled'>; requested_on: string; scheduled_on: string | null; performed_on: string | null;
  due_on: string | null; published_at: string | null; report_id: string | null; image_ids: string[];
  /** Já abriu o resultado que está no ar. */
  opened?: boolean;
  /** Abriu um resultado que a clínica depois retirou ou trocou. */
  revised?: boolean;
  /** Primeira previsão, quando ela mudou. */
  first_due_on?: string | null;
}
export interface UnitSettings { id: string; name: string; phone: string | null; active: boolean }
export interface PersonSettings {
  id: string; name: string; email: string; active: boolean; allUnits: boolean; unitIds: string[]; permissions: string[];
  /** WhatsApp da pessoa, opcional. */
  phone: string | null;
  /** Já entrou alguma vez. */
  signedIn: boolean;
}
export interface OrganizationSettings {
  name: string; brandColor: string | null; shareCustomers: boolean; privacyNotice: string | null; units: UnitSettings[]; people: PersonSettings[];
  /** Última cópia de segurança do banco. `late`: a cópia do banco ou de algum arquivo está atrasada. */
  backup: { copiedAt: string | null; late: boolean };
}
export type ExamCategory = 'imaging' | 'heart' | 'blood' | 'hormones' | 'urine_stool' | 'infections' | 'tissue' | 'skin' | 'eyes' | 'other';
export interface TypeSettings { id: string; name: string; days: number; businessDays: boolean; active: boolean; category: ExamCategory }
export interface ProfessionalSettings {
  id: string; name: string; userId: string | null; active: boolean;
  /** Exames sem resultado sob responsabilidade da pessoa. */
  open: number;
}
export interface LaboratorySettings { id: string; name: string; active: boolean }
export interface ExamSettings {
  types: TypeSettings[]; professionals: ProfessionalSettings[]; laboratories: LaboratorySettings[]; 
  /** `national` vem pronto; `works` marca que a clínica trabalha nele. */
  holidays: { day: string; description: string; national: boolean; works: boolean }[];
}

/** O que o tutor vê pelo link. */
export interface PortalHome { organization: string; brand_color: string | null; privacy_notice: string | null; today: string; exams: PortalExam[] }
/** Lugares em que a pessoa é cliente, quando há mais de um. */
export interface PortalChoice { id: string; organization: string; units: string[] }
/** O que falta para entrar: criar a senha, usar a que já existe ou dizer em qual clínica. */
export type PortalStep = { create_password: true } | { has_password: true } | { choices: PortalChoice[] };
export interface PortalEntry { organization: string; brand_color: string | null }

/** Código do link e, para quem vê todos os exames, o código fixo de entrada do tutor. */
export interface TutorAccess { code: string; entry: string | null }

/** Resposta de um link que não abre mais. */
export interface PortalContacts { organization: string; brand_color: string | null; contacts: { unit: string; phone: string }[] }

/** Erros que a tela trata de forma própria. */
export type ErrorCode = 'choose_customer' | 'repeated_exam' | 'stale' | 'key_reused' | 'denied' | 'invalid' | 'signed_out';
