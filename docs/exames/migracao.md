# Migração do central-exames para o fluy
22/12/2026. Plano proposto (P027), nada executado. Origem: [Marcel-Assis/central-exames](https://github.com/Marcel-Assis/central-exames), commit `e8b03c9664aa896c03488cf20e6152f2ee3a08c8`. A origem é só leitura: não será alterada, e fica como histórico.

## Situação da origem
- Nunca foi publicada. A documentação dela informa que o banco não recebeu dados reais.
- Testes executados em 22/12/2026 em outra conversa deste projeto: 124 de 125 unitários passaram e 1 foi pulado; 58 de 60 no navegador passaram. As 2 falhas são o mesmo teste, do atalho Alt+N, em desktop e celular.
- Existem **duas interfaces**: `src/` é uma demonstração em memória; `live/` fala com o servidor. Existem **dois servidores**: `server/start.mjs` para Linux e `worker/` para Cloudflare. Só `live/` e `worker/` seguem adiante.

## O que vai para onde
| Origem | Destino | O que fazer |
|---|---|---|
| `live/main.tsx`, `CatalogPanel`, `MembersPanel`, `workflow.ts` | `apps/web/src/modules/exams/` | trazer e dividir; separar entrada e menu em `shell/` |
| `live/OwnerPortal.tsx`, `OwnerReport.tsx` | `apps/web/src/portal/` | trazer; trocar login por link e acrescentar imagens |
| `src/Modal.tsx`, `src/live-client.mjs`, `src/style.css`, `live/live.css` | `apps/web/src/` | trazer; são as peças de `src/` usadas por `live/` |
| `worker/index.mjs`, `core.mjs`, `db.mjs` | `apps/api/src/` | trazer; retirar clínica fixa, projeto Supabase fixo e rotas de ativação por CPF |
| `worker/owner-limiter.mjs` | `apps/api/src/core/` | adaptar para limitar tentativas de link |
| `server/gateway.mjs`, `server/staff-auth.mjs` | `apps/api/src/` | trazer; separar o que é núcleo do que é exames |
| `server/cpf.mjs` | `apps/api/src/core/` | trazer só se o CPF opcional for usado |
| `server/storage.mjs`, `report-upload.mjs`, `scanner.mjs` | `apps/api/src/core/` | reescrever: dependem de arquivos em disco e de programas do Linux; reaproveitar as verificações |
| `supabase/migrations/` (20 arquivos) | `supabase/migrations/` | não copiar; escrever versão inicial limpa (abaixo) |
| `supabase/tests/` | `supabase/tests/` | adaptar os cenários aos novos nomes |
| `tests/` das peças trazidas, `e2e/live*.spec.ts` | junto do código, `tests/e2e/` | trazer com a peça correspondente |
| `docs/regras-de-negocio.md`, `ux.md`, `privacidade-operacional.md`, `backup-recuperacao.md` | `docs/exames/` | resumir o que continua válido |
| `deploy/edge/`, `.github/workflows/` | `apps/api/`, `.github/workflows/` | usar como referência |

**Fica para trás:** `prototype/`; o servidor Linux (`start`, `http-bridge`, `runtime`, `live-static`, `private-spool`, `resumable-reports`, `clinic-sync`, `db-config`); a entrada por CPF e senha (`owner-login`, `owner-first-access`, `owner-activation`, `owner-provision`, `OwnerAccessPanel`); `supabase/schema/`, que repete arquivos de `migrations/`; e os diários `execucao.md`, `testes.md` e `roadmap.md`.

**Depois do piloto, se fizer falta:** fila sem internet (`live/offline.mjs`, `OfflineQueue.tsx`), retomada de envio e otimização de PDF. Funcionam na origem, mas aumentam muito o que precisa ser mantido e testado. As telas de `src/` servem de referência visual.

## Banco: versão inicial limpa
| Origem | Fluy | Mudança |
|---|---|---|
| `clinics` | `core.organizations` | mais os módulos ativos |
| `memberships`, `membership_permissions` | `core`, mesmos nomes | permissões com prefixo do módulo |
| `tutors` | `core.customers` | celular entra; CPF, hoje obrigatório, vira opcional |
| `pets` | `core.beneficiaries` | espécie e raça continuam |
| `tutor_accounts`, `owner_proofs`, `owner_provision_jobs` | `core.access_links` | substituídas por links com hash, validade e cancelamento |
| `audit_events`, `idempotency_keys` | `core`, mesmos nomes | sem mudança de conceito |
| `access_events` | `core.access_events` | registra o link usado |
| `professionals`, `laboratories`, `exam_types`, `exam_rules`, `clinic_calendar`, `exams` | `exams` | manter regras e restrições |
| `report_versions` | `exams.report_versions` | um laudo vigente por exame, como hoje |
| não existe | `exams.attachments` | várias imagens por exame; hoje o banco e o armazenamento só aceitam PDF |
| não existe | `core.notifications` | mensagens a enviar e resumo diário |

Manter da origem: chaves compostas por empresa, RLS forçada, nenhum acesso direto do navegador, controle de versão contra edição simultânea e nomes de arquivo aleatórios.

O projeto Supabase citado na origem não aparece na conta conectada ao projeto. A proposta é um projeto novo do Fluy, criado só com autorização do fundador.

## Ordem, um pull request por etapa
1. **Base:** pastas, build, CI, verificação de fronteiras entre módulos. Sem banco remoto.
2. **Banco:** `core` e `exams`, com testes de isolamento entre duas empresas fictícias.
3. **Equipe:** login, permissões, registro de exame e painel de prazos.
4. **Arquivos:** laudo e imagens com verificação. Só conferência de formato, sem antivírus (P029).
5. **Tutor:** link, acompanhamento, laudo e imagens; mensagem pronta para a recepção.
6. **Avisos e piloto:** resumo diário, ensaio de restauração e critérios de [antes de usar dados reais](README.md#antes-de-usar-dados-reais).

Cada etapa registra no pull request o que foi trazido, o commit de origem e os testes realmente executados. Somente dados fictícios.
