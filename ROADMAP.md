# Roadmap Fluy

## Sequência vigente (22/12/2026, D024)
| Ordem | Entrega | Situação |
|---|---|---|
| 1 | Central de exames, piloto em uma clínica veterinária: seis etapas em [migracao.md](docs/exames/migracao.md#ordem-um-pull-request-por-etapa) | planejamento |
| 2 | Envio automático pelo WhatsApp oficial, em vez da mensagem pronta | depende da Meta |
| depois | Agenda, atendimento, estoque e gestão, em ordem a decidir com o resultado do piloto | especificações preservadas |

Tudo abaixo é o planejamento anterior, mantido como histórico e como base dos próximos módulos.

---

## Planejamento anterior
2026-11-28 — pré-desenvolvimento. Não confundir versão inicial de documento com conclusão.
| Frente | Estado | Próximo resultado |
|---|---|---|
| Mercado | v0.1 | matriz ~20 concorrentes, evidências primárias, testes e entrevistas |
| Produto | v0.1 | mapa de jobs, requisitos e critérios por prioridade |
| UX | v0.1 | protótipos e teste de jornadas principais/exceções |
| Técnica/Meta | v0.1 | elegibilidade, app review, spike Coexistence e agenda |
| LGPD | v0.1 | inventário, contratos, threat model |
| Negócio | v0.1 | preço total, custos reais, cenários e aquisição |
| Piloto | v0.1 | diagnóstico clínica, baseline, autorização e plano de rollback |
| Consolidação | pendente | requisitos e design aprovados, backlog de engenharia |
## Implementação em lotes
A: infraestrutura independente, schemas e CI. B: motor agenda e testes concorrentes. C: painel de agenda e cadastro/histórico de clientes, sem inbox. D: Meta em teste, máquina de estados, templates, handoff. E: lista espera, notificações, métricas, testes de falha. F: onboarding e piloto controlado. G: lançamento comum com billing, suporte e aquisição. G2: Business com inbox, setores, filas, suporte assistido e validação econômica. H: piloto veterinário Business e expansão. Gates do piloto prevalecem sobre sequência. A/B podem avançar em paralelo com curadoria sem conectar número real.
## Lote 02
Matriz documental de 20 fornecedores registrada em docs/08-matriz-competitiva.md; preços equivalentes, avaliações independentes e demos pendentes. Requisitos F01–F20 em docs/09-requisitos-produto.md. Próxima fase: UX detalhada, prova Meta e diagnóstico piloto. Inbox de conversas antes previsto no piloto: substituído pela decisão D011 de separar oferta comum e Business. Piloto estética não depende de inbox; Business validado antes da veterinária.

## Decisão D011 — segmentação comercial
Oferta comum: agenda, automação, cadastro/histórico de clientes, lista de espera e handoff app/Web; autosserviço. Oferta Business: CRM de WhatsApp, multiatendimento, setores, funil e suporte individualizado, com preço maior. Infraestrutura comum, entitlements no backend e UX adaptada. Preço e SLA a validar; ver docs/04-negocio.md e docs/09-requisitos-produto.md.

## Gate de transmissão e grupos
Antes do piloto, inventariar listas/grupos/comunidades e recursos perdidos; campanha básica oficial ou alternativa sem Coexistence para quem depende de listas. Campanhas avançadas Business a validar. Ver docs/10-campanhas-grupos.md; não oferecer gestão de grupos pela API em Coexistence.

## FinOps e continuidade — requisitos transversais
Lote A: orçamento, telemetria por tenant, backups e runbooks; B: agenda fail-closed e testes concorrentes/falha; C: snapshot contingência/exportação; D/E: filas crítica/marketing, ledger, retry/DLQ e reconciliação; F: simulação de indisponibilidade e restauração antes de ativar piloto; G/G2: pacotes opcionais e suporte/SLA somente após medir custos e capacidade. Ver docs/11-finops.md e docs/12-continuidade.md.

## D012 — Land and Expand
Desde lote A modelar catálogo/entitlements/ledger e telemetria. G: validar preços, billing, créditos e upsells com sandbox e testes de margem antes de comercializar; priorizar núcleo e piloto estética, depois Business e veterinária. Ver docs/13-upsells-monetizacao.md.

## D013 — backoffice, painel do assinante e fiscal
A: identidades administrativas, RBAC, auditoria, tenant e fiscal profiles segregados; C: admin mínimo, painel Meu negócio e Minha assinatura, finanças básicas; F: piloto com suporte e indicadores; antes de G/G2 e primeira cobrança real: formalização/contador, PSP, conciliação, emissão NFS-e própria (manual assistida aceitável), documentos e exportação. Depois: módulo fiscal cliente homologado, emissão manual/lote/recorrente e administração avançada. CRM interno e fiscal não dependem de Business. Ver docs/14-backoffice-admin.md a docs/16-fiscal-brasil.md.

## D014 — foco e ordem de valor
Entrada: agendamento WhatsApp; ativação: agenda/contatos/lembretes/espera; retenção: gestão e finanças básicas compreensíveis; expansão: módulos e Business. Foco inicial em serviços de microempreendedores brasileiros, não ERP generalista. Priorizar jornada solo e depois equipe; arquitetura extensível e gates mantidos. Ver docs/17-visao-posicionamento.md.

## D015 — expansão comércio e híbrido
Modelar extensibilidade de catálogo, pedidos e estoque desde a fundação, sem implementar comércio completo no piloto estética. Após validação núcleo, pesquisar vendedores e concorrentes, spike catálogo/pedidos Meta, piloto comércio com estoque transacional e entrega/retirada simples, fiscal e pagamentos homologados conforme escopo. Business/veterinária mantidos; sequência exata expansão após evidência. Ver docs/18-comercio-produtos.md.

## D016 — integração e evolução guiada (prevalece sobre D015 quanto ao faseamento comercial)
Piloto agenda e teste de vendas mistas; lançamento proposto com cadastro, venda/pedido manual, estoque básico e financeiro comum, indicadores, metas e recomendações acionáveis. Automação avançada pedidos após homologação; CRM Business e módulos conforme gates. Fiscal automatizado do assinante pós-lançamento; faturamento fiscal próprio antes de cobrar. Validar escopo sem sacrificar confiabilidade. Ver docs/19-gestao-evolucao.md.

## D017 — personalização e financeiro independente de integração
A/B: calendário como visão, recursos compartilhados, alocações/holds e eventos internos; C: agenda padrão, múltiplas agendas/visões, registro manual de pagamentos multicanal, vendas mistas e financeiro comum; piloto: conflitos cross-calendar, Pix externo, maquininha, parcial/parcelado/estorno e caixa; G: matriz de entitlements e capacidade baseada em valor/custo. Integrações avançadas após validação. Ver docs/20-personalizacao-financeiro-multicanal.md.

## D018 — motor de elegibilidade e reservas conjuntas
A/B: matriz serviço/profissional, horários/exceções, beneficiários, preferências e alocações por recurso; preparar modelo grupo/item e commit atômico. Antes de automatizar banho e tosa: validar simultâneo/sequencial, preferências, conflitos e recuperação; etapas e logística avançadas após evidência. Ver docs/21-agendamento-elegibilidade-grupos.md.

## D019 — motor universal de regras condicionais
A/B: atributos tipados e resolvedor versionado, duração condicional antes de gerar slots; validar conflitos/fallback e transações. C/D: editor visual e coleta contextual via WhatsApp; preço/recursos/elegibilidade e preferências por candidato, grupos antes do piloto veterinário. Validar também segmentos não pet. Ver docs/22-motor-regras-condicionais.md.

## D020 — jornada e continuidade de atendimento
A/B: identidade tenant, papéis/escopos, regras e pendências; C/D: configuração assistida e simulador, jornada consumidor, ficha 360 e alertas, CPF protegido quando necessário; F: testar ausência, transferência, cobrança/financeiro, dedup e passagem de turno. Business: contexto na conversa e filas avançadas antes de veterinária. Ver docs/23-jornadas-identidade-pendencias.md.

## Prioridade vigente D021/D022 — MVP 0.1 (02/12/2026)
O roadmap histórico acima descreve a visão de produto; a sequência imediata é L00 prova Meta e fundação documental, L01 fundação segura, L02 agenda, L03 Flows/WhatsApp, L04 automações, L05 qualidade, L06 piloto controlado. Ver [plano detalhado](docs/mvp/execucao.md). Lista de espera, CRM inbox, financeiro, comércio, billing, campanhas e regras avançadas não bloqueiam o piloto 0.1. Gates de segurança/Coexistence/consentimento continuam obrigatórios. Nenhum prazo ou custo garantido. Prioridade atual L00; primeiro passo verificar recursos disponíveis e preparar sandbox oficial, sem ativar produção. Repositório público temporário, CI econômica e dados sintéticos.

## D023 — aprovação profissional no MVP
L00: acrescentar prova de mensagem interativa/template ao profissional e callback + Flow de alternativas; L02: solicitação pendente, alocação provisória, expiração, transições e painel; L03: notificações/botões/identidade do profissional; L04: recusa, alternativa, fila/timeout e lembretes; L05: concorrência, autorização, expiração e testes de ponta a ponta; L06: validar política e treinamento. Estimativa preliminar revisada 88–135h, reavaliar após spike. [Visão consolidada](docs/VISAO-FLUY.md) e [especificação D023](docs/mvp/aprovacao-profissional.md).
