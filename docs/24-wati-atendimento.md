# Benchmark Wati — atendimento e modelagem Fluy
Data: 2026-12-03. Pesquisa documental pública, sem conta de teste, acesso ao código, demonstração prática ou validação de APIs. Marketing, campanhas, anúncios, comércio e IA fora desta análise. Não modifica D021/D022 nem requisitos aprovados do piloto. Separar comportamento documentado do fornecedor e propostas próprias.

## Evidência funcional
| ID | Comportamento documentado | Fonte |
|---|---|---|
| W01 | Team Inbox: conversas, atribuição, notas internas, pesquisa, histórico, filtros de não respondidos/status/equipe/operador/tags/atributos | S1,S2 |
| W02 | Equipes, equipe padrão, operador em mais de uma equipe, atribuição manual, visibilidade restrita | S3,S4 |
| W03 | Round robin sequencial e distribuição pela menor quantidade de tickets abertos de operadores elegíveis online; capacidade cheia -> bot; reatribuição por não resposta em round robin; critérios dependem de plano/configuração | S5,S6 |
| W04 | Roteamento por palavra-chave para equipe, operador ou notificação; responsável habitual do contato pode ter prioridade, com fallback | S7,S8 |
| W05 | Status de conversa, pendência, resolução e expiração; relatórios distinguem resolução humana/bot, primeira resposta, tempo de resolução e atendimentos perdidos | S9,S10 |
| W06 | Etiquetas de conversa e atributos personalizados de contato são conceitos distintos; respostas rápidas com variáveis/mídia | S11,S12,S13 |
| W07 | Motor gatilho + filtro + ação, eventos e agendamento; várias regras compatíveis podem executar, mas um único chatbot/agente de IA assume; prioridade pela ordem da lista; automações podem transferir controle ao bot | S14,S15,S16,S17 |
| W08 | Chatbot builder com mensagens, perguntas, validações, condições, atualização de atributos/status, atribuição, pausa, integração HTTP GET/POST e nós de Flow | S18,S19 |
| W09 | Flows construídos visualmente/publicados, enviados por nó chatbot ou template; respostas mapeadas para atributos do contato; relatórios/exportação de respostas; API Wati de criação/gestão de Flows anunciada como futura na página atualizada 29/10/2026 | S20,S21,S22 |
| W10 | Coexistence documentado: app e API, sincronização de chats individuais/contatos e histórico de até seis meses quando disponível; grupos e tipos especiais não sincronizados, algumas limitações de recursos | S23,S24 |
| W11 | Relatórios de equipe e operador, FRT, resolução, abertas/pendentes e disponibilidade; escopo depende do plano | S10,S25 |

Não há evidência suficiente nesta pesquisa de um motor de disponibilidade transacional proprietário da Wati nem de suporte a endpoint Data Exchange arbitrário no editor de Flows da Wati. Chamada HTTP do chatbot não demonstra consulta dinâmica dentro do formulário. Meta oferece Data Exchange e exemplo Book an Appointment com endpoint (S26). Usar Cloud API oficial diretamente ou parceiro autorizado; não depender da API Wati nem copiar seu código/interface.

## Modelagem proposta Fluy (não aprovada, não implementada)
Separar contato (identidade), conversa (canal/número/identidade e histórico), ticket (demanda com estado e dono), equipe/setor, operador, responsável de referência do contato e pendência interna. Um contato pode ter várias conversas e tickets históricos; no começo Business, um ticket operacional ativo por conversa, tarefas vinculadas para assuntos/setores paralelos e possibilidade de dividir depois. Não confundir atribuição de operador com profissional de agenda.

### Núcleo 0.1, sem inbox
Receber webhook, normalizar evento, dedup, verificar identidade/tenant e janela de atendimento; consultar sessão e modo humano/bot; regras mínimas configuráveis para início, palavras-chave explícitas, botões, ausência, Flow novo/gestão, fallback humano e pausa. Flow nativo dinâmico consulta serviços, elegibilidade e disponibilidade; confirmação apenas após commit, não salvar horários como atributos soltos. Estado de sessão, outbox, logs de execução redigidos e políticas de custo. Sem editor visual genérico, equipes/atribuição completas, armazenamento irrestrito de histórico ou mudança de prioridade do L00. Aproveitar contratos simples de evento/ação para evitar reescrita.

### Business futuro
- Inbox com Sem responsável, Meus, Equipe, Aguardando cliente, Pendências vencidas, Resolvidos; busca, filtros, mensagens, respostas rápidas, notas privadas, anexos protegidos e ficha cliente/agenda/pendências. Mostrar responsável, idade da demanda, última mensagem, canal, estado de automação, janela Meta e falhas.
- Estados operacionais: fila/atribuído/em atendimento/aguardando cliente/aguardando ação interna/resolvido; reabertura ou novo ticket conforme política; prioridade, não lido, espera de resposta, prazo SLA e janela Meta são dimensões independentes. Expiração de 24h não resolve ticket. Mensagem interna, bot e resposta humana têm origens distintas.
- Elegibilidade: tenant e papel, equipe, habilidade, turno/ausência, presença recente, capacidade e regras de prioridade. Atribuição manual autorizada > proprietário/continuidade elegível conforme política > equipe de assunto > algoritmo da equipe > fila padrão visível. Operador indisponível não recebe novas atribuições; ausência com tickets atuais gera revisão/transferência, não perda.
- Round robin com cursor persistido por equipe; menor carga com contagem de tickets ativos e desempate determinístico (última atribuição/ordem estável). Considerar pesos/pendências mais tarde mediante métricas. Limite e cursor atualizados atomicamente sob lock, revalidar elegibilidade; fila sem capacidade, não atribuir ao bot como se fosse humano. Reatribuir por prazo com job versionado, cancelar ao responder, excluir tentados e limitar tentativas; escalonar líder. Transferência entre setores auditada, um responsável principal, colaboração por tarefas vinculadas. Bot pausado em atendimento humano, retomada explícita ou regra autorizada; não assumir identificação individual de agente via app Business/echo.
- Motor de regras: evento tipado + predicados AND/OR + ações allowlist + prioridade + versão + escopo. Ações: enviar resposta, abrir Flow, atribuir setor/operador, adicionar tag, criar pendência, notificar líder, pausar bot, alterar estado permitido. Prioridade explícita; ações mutuamente exclusivas (resposta principal, dono, execução de bot) primeiro vencedor válido, ações independentes combináveis, prevenir loops com correlation id/limite de profundidade, idempotência por evento/regra/ação; simulação e trilha de por que regra rodou/foi pulada. Automação não toma conversa humana ativa sem política explícita. Não executar JS/SQL arbitrário nem HTTP livre; conectores aprovados, allowlist, SSRF, secrets e timeout.
- Editor simples primeiro (Quando/Se/Então), presets editáveis e preview; grafo visual apenas após validar necessidade. Chatbot (sequência/máquina de estados) separado de regra (decisão por evento) e WhatsApp Flow (formulário Meta). Publicação versionada, draft, validação de referências, ciclos, transições, limite de passos, rollback; sessão fixada à versão. Agenda como serviço de domínio, sem acesso direto a DB pelo editor.
- Dados propostos: conversations, messages, tickets, teams, team_members, operator_presence, routing_policies, team_assignment_cursors, ticket_assignments, ticket_events, ticket_sla_jobs, internal_notes, ticket_tasks, tags, ticket_tags, contact_attribute_definitions/values, quick_replies, automation_rules/versions/runs, workflow_definitions/versions/sessions, flow_submissions. Reusar customers, customer_identities, memberships, whatsapp_connections, webhook_events, outbox e audit do 0.1. Tenant e FKs compostas, RLS, minimização/retenção, índice por fila/status/data, mensagens com ID externo único; anexos privados. Nenhum dado real em Git.
- Coexistence: echo/sync homologado por tipo/dispositivo, dedup e reconciliação; origem app/API/bot/humano, não inferir pessoa responsável por mensagem do app compartilhado. Para métricas e ownership confiáveis, usar Fluy como canal primário da equipe; app como fallback/manual autorizado. Sem acesso a grupos/recursos não suportados. Validar rollback e evitar segunda automação concorrente do app.
- Métricas: primeira resposta humana e automática separadas, tempo de resolução, tempo em espera, backlog, sem responsável, SLA violado, reabertura, transferências, carga por operador, taxa de handoff, custo por ticket e falhas; não usar não lido como proxy de resolução. Baseline/denominadores e tempo útil explícitos; presença online não equivale a produtividade.

## Aceite futuro e esforço indicativo
Concorrência: N tickets simultâneos e múltiplas réplicas não ultrapassam capacidade nem duplicam dono; cursor justo, ausência, mudança de equipe, carga empatada e fila cheia. Dois operadores assumindo mesma conversa: um sucesso e conflito explícito. Job de SLA obsoleto não reatribui após resposta; troca de turno, reabertura, falha externa, webhook repetido/fora de ordem, janela Meta fechada e echo app não geram dupla resposta. Testes de RLS/escopo por equipe e anexos, modo humano, regras conflitantes, simulação, ciclo, retries, rollback e métricas. Requisitos de 0.1 e gates já aprovados permanecem.
Estimativa preliminar adicional após 0.1 (não compromisso): inbox/mensagens/segurança 25–40h; equipes/atribuição 15–25h; estados/SLA/pendências 15–25h; regras configuráveis 15–25h; UX/relatórios/testes 20–35h = 90–150h; editor visual genérico 30–60h extra se necessário. Reestimar após prova Meta. Sem marketing/IA.

## Fontes públicas consultadas em 2026-12-03
S1 https://support.wati.io/en/articles/11462955-introduction-to-wati-s-team-inbox
S2 https://support.wati.io/en/articles/11463016-how-to-search-or-filter-conversations-in-team-inbox
S3 https://support.wati.io/pt-BR/articles/15458153-entendendo-operadores-equipes-e-atribuicao-de-chat-no-wati
S4 https://support.wati.io/en/articles/11865694-how-to-manage-chat-visibility-to-restrict-access-to-assigned-conversations
S5 https://support.wati.io/en/articles/14270796-how-to-use-round-robin-assignment-for-chats-in-wati
S6 https://support.wati.io/en/articles/16843441-how-away-mode-works-in-wati
S7 https://support.wati.io/en/articles/11463190-how-to-set-up-routing
S8 https://support.wati.io/en/articles/14276824-how-to-use-contact-owner-based-routing-in-wati
S9 https://support.wati.io/en/articles/11463004-understanding-chat-statuses-in-team-inbox
S10 https://support.wati.io/en/articles/11463143-how-to-schedule-and-use-the-team-inbox-report
S11 https://support.wati.io/en/articles/11463012-how-to-add-and-use-tags-in-wati-conversations
S12 https://support.wati.io/en/articles/11463439-how-to-add-and-use-contact-attributes-in-wati
S13 https://support.wati.io/en/articles/11463011-how-to-create-and-use-quick-replies-in-wati
S14 https://support.wati.io/en/articles/11463193-understanding-rule-based-automation-in-wati
S15 https://support.wati.io/en/articles/12321649-how-to-set-up-triggers-in-rules
S16 https://support.wati.io/en/articles/11463196-how-to-set-up-filters-in-rules
S17 https://support.wati.io/en/articles/11463197-how-to-set-up-actions-in-rules
S18 https://support.wati.io/en/articles/11463029-guide-to-chatbot-nodes-in-wati
S19 https://support.wati.io/en/articles/11463025-how-to-use-webhooks-in-wati-s-chatbot-builder
S20 https://support.wati.io/en/articles/11463180-how-to-create-and-use-whatsapp-flows-in-wati
S21 https://www.wati.io/pt-br/developer/whatsapp-flows-api/
S22 https://support.wati.io/en/articles/15602106-how-to-view-track-and-export-whatsapp-flow-responses
S23 https://support.wati.io/en/articles/11822402-introducing-whatsapp-coexistence
S24 https://support.wati.io/en/articles/11822421-how-to-connect-your-whatsapp-number-to-wati-via-whatsapp-coexistence-coex
S25 https://support.wati.io/en/articles/11463147-understanding-the-operator-performance-report
S26 https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/changelog/
