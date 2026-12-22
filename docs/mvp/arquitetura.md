# Arquitetura e contratos — proposta 0.1

> **22/12/2026:** pastas e fronteiras entre módulos passam a seguir a proposta em [arquitetura dos módulos](../arquitetura-modulos.md). As regras de agenda abaixo continuam como referência do módulo futuro.

Baseline 2026-12-02. Sem código implementado. Confirmar versões/limites oficiais antes de instalar dependências. Monólito modular: React + Vite + TypeScript, PWA/CSS, Cloudflare Pages (UI) e Worker (HTTP, integração Meta e jobs), Supabase Auth + PostgreSQL. Vitest para unit/integração, Playwright somente jornadas críticas. Alternativas devem ser justificadas em decisões.md. Projeto separado de outros produtos; ambientes dev/staging/prod, nunca dados reais em teste.

## Layout alvo (não existente)
apps/web, apps/api, packages/domain (agenda e políticas), packages/contracts (schemas e tipos), packages/ui, packages/whatsapp (adaptador + Flows), supabase/migrations e tests, tests/integration, tests/e2e, tests/fixtures. docs/mvp é especificação vigente. Usar lockfile e versões fixadas, scripts claros, .env.example apenas placeholders, .gitignore e SECURITY.md antes de código. Não criar boilerplate sem propósito.

## Limites de domínio
UI -> API autenticada -> serviço de agenda -> transação Postgres. Meta -> webhook validado/endpoint Flow criptografado -> adaptador -> mesmos comandos de domínio. Outbox/jobs persistidos -> cron/worker -> provedor -> status/reconciliação. Agenda opera mesmo sem Meta. Não usar polling agressivo; Realtime restrito ao tenant ou revalidação simples. Provedor substituível sem duplicar regras. Sem IA.

## Modelo conceitual (nomes provisórios)
| Entidade | Campos/invariantes essenciais |
|---|---|
| organizations, organization_settings | id, timezone, políticas, flags e orçamento; nome público separado de configurações privadas |
| memberships | org, auth user, papel, status, vínculo profissional; unicidade org/user |
| professionals, services, professional_services | ativos, elegibilidade, duração/buffers/preço e visibilidade |
| working_hours, calendar_blocks | expediente local, exceções, motivo mínimo; bloqueio por org/recurso |
| customers, customer_identities | ID interno, nome, tipo de identidade, escopo do provedor e identificador único no escopo; telefone opcional |
| resources, service_resources | recurso exclusivo, unidade física; elegibilidade e exigência por serviço |
| appointments | cliente, serviço, profissional, start/end UTC, snapshot preço/duração/regras, status, origem, confirmação de presença, version |
| allocations | org, recurso (inclui profissional), intervalo ocupado [start,end), status ativo, appointment/hold; exclusão de sobreposição |
| appointment_events | histórico append-only, ator, origem, transição, idempotência |
| whatsapp_connections | metadados da conexão, referência para secrets (não tokens), status, escopo WABA/número |
| conversation_states, flow_sessions | escopo, pausa, versão, token opaco/hash, validade, ação permitida e contexto mínimo |
| message_templates, webhook_events | versão/categoria/estado de aprovação; dedup evento, hash, processamento |
| notification_jobs, message_deliveries | outbox idempotente, tipo, execução, tentativa, vencimento, status e ID externo |
| usage_records, communication_preferences, audit_logs | estimativa/fatura/versão de tarifa, consentimentos/finalidade, auditoria redigida |

25 entidades conceituais; podem ser consolidadas mediante justificativa. UUID, timestamps UTC, fuso IANA por empresa, centavos inteiros, constraints CHECK, FKs compostas com org para impedir referência cruzada, índices por tenant/data/recurso, soft delete só quando necessário, retenção e anonimização. Não armazenar payloads completos por padrão. Profissional e recurso são alocáveis sob uma mesma autoridade; múltiplas agendas são visões, não bancos independentes.

## Invariantes e algoritmo
Resolver serviço/eligibilidade/atributos antes de ofertar slots; gerar horários discretos dentro da interseção de expedientes, buffers inclusive, subtrair intervalos ocupados, revalidar política e versões no commit. Usar tstzrange [início,fim) e restrição de exclusão GiST (btree_gist quando necessário) por tenant/recurso; todas alocações, eventos e outbox na mesma transação. Ordenar locks de forma determinística; mudanças de disponibilidade/configuração devem serializar com criação de reserva por recurso/dia ou outra estratégia demonstrada. Bloqueios precisam respeitar compromissos existentes; nunca furar constraints com intervenção manual. Holds expirados limpos sob lock; não usar now() em predicado de índice. Capacidade maior que 1 só com unidades alocáveis ou lock/contagem transacional testada; fora do MVP se não necessário. Preferência obrigatória não substituída sem aceite; qualquer profissional atribuído deterministamente entre elegíveis, reconsultar em corrida. Reagendamento troca alocações atomicamente. Não confirmar antes do commit. Idempotência por tenant/canal/operação + chave/hash; mesma chave com conteúdo diferente rejeitada. Entrega externa não é exactly-once; reconciliar ambiguidade de timeout e status antes de repetir. Teste com Postgres real obrigatório.

## Contratos HTTP propostos
GET /api/availability?service&professional&date; GET/POST /api/appointments; POST /api/appointments/:id/reschedule e /cancel; PATCH /api/appointments/:id/status; GET/POST /api/services e /api/professionals, PATCH /api/services/:id; POST /api/calendar/blocks; GET /api/customers, /api/metrics, /api/usage; GET/POST /webhooks/whatsapp; POST /flows/:connection; GET /health. CRUD complementar de configurações, vínculos e expediente conforme telas. Validar schema, tamanho, fuso, IDs, papel, tenant e idempotency key. 400 dados inválidos, 401 sem sessão, 403 sem permissão, 404 recurso não acessível, 409 conflito, 429 limite, 503 indisponibilidade; erros sem PII. Nunca aceitar tenant, preço, autorização ou disponibilidade apenas do cliente. Health sem informações sensíveis.

## Segurança e LGPD
RLS + grants explícitos em toda tabela exposta; policies SELECT/INSERT/UPDATE/DELETE com membership e papel, USING/WITH CHECK. Teste org A/B e profissional A/B com JWT real. Não autorizar por user_metadata; não expor service_role, chave privada RSA, tokens ou segredos. Preferir SECURITY INVOKER; se privilégio elevado for indispensável, schema privado, verificação explícita de autorização e revoke/grants mínimos. API privilegiada revalida todos os vínculos. TLS, verificação HMAC sobre bytes brutos do webhook, anti-replay, limite de corpo, rate limit, CORS restrito, CSP, validação XSS/CSRF conforme sessão, logs redigidos, rotação de secrets, MFA administrativo quando aplicável, trilha de auditoria. Criptografia de Flows conforme protocolo oficial não equivale a E2EE do produto inteiro. Backup independente criptografado e teste de restore; nunca backup público.
Mapear dados/finalidades/base legal, papéis controlador/operador, suboperadores, transferências, retenção, exportação/correção/exclusão, resposta a incidente e opt-out. Clínica tende a controladora, Fluy operador no agendamento; validar contrato e bases legais, inclusive eventual dado sensível inferido por procedimento. Não publicar dados identificáveis, tokens, logs, dumps, nomes de clientes, detalhes particulares da clínica em repo/PR/Actions. Dados sintéticos apenas.

## Referências oficiais para revalidação
https://www.postgresql.org/docs/current/rangetypes.html
https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/api/securing-your-api
https://supabase.com/changelog
https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte
Referências de implementação; não equivalem a testes ou auditoria concluídos.

## D023 — extensão obrigatória do núcleo
Incluir booking_requests/approval_actions ou modelo equivalente com estados pendente/aceito/recusado/expirado/cancelado, versão, destinatário autorizado, expiry, alocações e outbox. API proposta GET /api/booking-requests, POST /api/booking-requests/:id/approve|reject|cancel; mesmos comandos de domínio pelos webhooks assinados. POST /api/appointments não deve confirmar automaticamente solicitação Flow. Locks/constraints de alocação valem durante espera, aprovação e expiração; token opaco por ação e destinatário, callback idempotente e revalidação transacional; decisão do painel autenticada. Ver [D023](aprovacao-profissional.md), prevalece sobre confirmação no commit inicial.
