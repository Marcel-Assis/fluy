# Registro de decisões do piloto
2026-12-02. D001–D020 preservadas em docs/06-governanca.md e documentos temáticos. Este registro governa prioridades 0.1; para progresso leia PROJECT_STATE.md.

| ID | Estado | Decisão / consequência |
|---|---|---|
| D021 | Aprovada pelo fundador | Começar com pequenas funções úteis no piloto estética: agenda integrada + WhatsApp Flows, automação determinística, sem IA e sem inbox CRM. Lista de espera, financeiro, comércio, campanhas, grupos, billing e regras avançadas ficam fora deste piloto mesmo quando previstos na visão anterior. |
| D022 | Aprovada pelo fundador | Repositório temporariamente público para CI e documentação consumível por múltiplas IAs; preservar histórico, estado vivo e segurança. Não mudar visibilidade automaticamente; tornar privado depois não remove cópias públicas. |
| P021 | Proposta técnica | React/Vite/TypeScript, Cloudflare Pages/Workers e Supabase independente; confirmar compatibilidade, quotas e versões em L00/L01. |
| P022 | Proposta operacional | Número de teste primeiro; Tech Provider próprio ou parceiro oficial para número comercial conforme elegibilidade. Não escolher parceiro ou abrir empresa sem decisão. |
| P023 | Proposta funcional | Papéis proprietário/recepção/profissional, default lembrete 24h, grade 15 min, TTL 3 min se hold necessário, custo e metas em execucao.md. Validar diagnóstico; não hardcode segmento. |
| P024 | Proposta de execução | Lotes 00–06, 80–120h esforço e 6–12h manual, CI por impacto, suite completa por gates. Estimativa não compromisso. |

## Pendências e riscos
- Meta: CNPJ/verificação, versão Embedded Signup (v4/v5 divergentes nos docs históricos), permissões, elegibilidade e continuidade Business/Web, parceiro e tarifas. Bloqueia número principal, não agenda sandbox.
- Infra: quotas reais de Supabase/Cloudflare/GitHub, separação de ambientes, domínio e planos pagos. Bloqueia provisionamento seguro/produção.
- Clínica: configuração real, necessidade de recursos, políticas, baseline e autorização; bloqueia uso real.
- Segurança/LGPD: inventário, contrato, retenção e transferência internacional, ameaça, backup e restore; bloqueia produção.
- Marca/domínio e formalização fiscal: antes de venda; piloto não autoriza cobrança comercial.
- Estimativa subavaliada, código gerado com falhas, escopo inflando, indisponibilidade gratuita, custo do parceiro: reestimar após spike, gates e revisão.
- Repo público: código/docs podem ser copiados; usar apenas sintéticos, secrets em vault, revisão de diff/logs, privilégios mínimos; incidentes de credencial exigem revogação/rotação imediata, não apenas apagar commit.

## Como mudar
Registrar data, autor/solicitante (papel, sem dados privados), ID novo, contexto, decisão anterior substituída, decisão atual, alternativas, consequência em requisitos/arquitetura/custo/testes/prazo, evidência, responsável e próximo gate. Marcar proposta, aprovada, substituída ou rejeitada. Atualizar documentos afetados e PROJECT_STATE na mesma alteração; não apagar histórico. Dúvidas externas permanecem pendentes até prova. Não converter sugestão de IA em decisão do fundador.

## D023 — decisão aprovada (03/12/2026)
Fundador solicita aprovação pelo profissional de nova solicitação de agendamento via WhatsApp Flows; se recusar, devolver para cliente escolher outro horário/dia. Substitui confirmação imediata do D021 no piloto. Alocação provisória, prazo proposto de 30 min, painel de pendências, botões em WhatsApp individual autorizado, tratamento de expiração, remarcação com aprovação e estimativa adicional são propostas técnicas/operacionais a validar, não políticas confirmadas pelo fundador. Sem autoaceite ou CRM novo. [Especificação](aprovacao-profissional.md), [visão completa](../VISAO-FLUY.md).
