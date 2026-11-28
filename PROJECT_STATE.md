# Estado vivo do Fluy
2026-11-28 — lote 01, fundação documental.
Nome definido: Fluy. Repositório privado Marcel-Assis/fluy. Visão: atendimento, agenda, gestão e recuperação de faturamento com WhatsApp oficial, UX simples e preço acessível. Piloto: clínica de estética; validação seguinte: veterinária onde fundador trabalha. Não há autorização para conectar números ou enviar mensagens reais.
Documentação inicial em docs/INDEX.md. Todas as curadorias estão em v0.1; cinco concorrentes com fontes próprias e evidências iniciais Sebrae/Meta/Postgres/ANPD. Nenhum software concorrente foi testado, nenhuma entrevista foi feita, nenhum teste de engenharia executado, nenhuma API Meta conectada, nenhuma aprovação obtida. Não há código nem deploy.
Próximo lote: aprofundar matriz competitiva (~20 concorrentes, separar fontes próprias/terceiros), checklist de requisitos/limitações Meta v4 e diagnóstico piloto; atualizar docs e roadmap. Bloqueadores produção: elegibilidade e aprovação Meta, diagnóstico/consentimento proprietária, agenda concorrente testada, marca e LGPD. Preços, arquitetura e metas documentados como hipóteses.
Ao retomar: ler AGENTS.md, README.md, ROADMAP.md, docs/INDEX.md; confirmar estado no Git e atualizar este arquivo em cada lote. Não depender da memória do chat.
Adendo 2026-11-28: fundador sem CNPJ; preservar WhatsApp Web é requisito. Investigação oficial e proposta de CRM multissetorial registradas em docs/07-crm-coexistence.md. Prioridades e custos a validar, nenhum teste real. Considerar versão Embedded Signup vigente, pois documentação atual menciona v5.

## Lote 02 — 2026-11-28
Matriz documental ampliada a 20 produtos em docs/08-matriz-competitiva.md (5 anteriores + 15 novos). Requisitos F01–F20 em docs/09-requisitos-produto.md. CRM básico no piloto, setores/equipe avançados no lançamento antes de veterinária. Preços comparáveis, avaliações, demos, entrevistas e testes ainda pendentes; SimplesVet preço bloqueado 403. Nova hipótese de contagem da franquia Meta em coexistência registrada, confirmar oficialmente. Próximo: jornadas UX detalhadas, diagnóstico da clínica, gate Meta/CNPJ, modelo de dados e critérios técnicos. Nenhum código, conta Meta ou deploy realizado.

## Decisão comercial D011 — 2026-11-28
Fundador definiu CRM de atendimento exclusivamente para empresas com preço maior e suporte individualizado. Substitui o trecho histórico 'CRM básico no piloto': oferta comum valida agenda/automação/contatos/handoff pelo app e Web, sem inbox. Business agrega inbox, setores, funcionários, funil e suporte assistido. R$39,90 individual, R$69,90 agenda equipe e R$249,90 Business são hipóteses, não preços confirmados; medir custo de suporte, assentos e SLA. Próxima curadoria UX separa as duas experiências. Sem código ou implantação.

## Adendo — campanhas e grupos (28/11/2026)
Documentada limitação de listas tradicionais e Groups API indisponível em Coexistence. Proposta: campanhas básicas autorizadas na oferta comum, avançadas no Business (CRM continua exclusivo), substituir listas antes de conectar número dependente delas ou optar por número separado/link. Comunidades e Business Broadcasts do app precisam teste. Ver docs/10-campanhas-grupos.md. Sem testes reais.

## Lote de FinOps e resiliência — 28/11/2026
Docs 11 e 12 publicados. Propostas: mensalidade inclui uso normal; extras pré-pagos para campanhas/mídia/IA futura se comprovado necessário; Meta faturada separadamente; custos e franquias hipotéticas, sem cobrança implementada. Continuidade: app/Web independente quando Meta disponível, snapshot local somente leitura, sem confirmações offline, fila durável e isolamento de campanhas, backups externos e restore ensaiado. Metas RPO/RTO não validadas nem SLA. Próximos gates: modelar ledger/quotas, testes de carga/falha, orçamento e plano de restore. Nenhuma infraestrutura, código ou teste executado neste lote.

## Decisão D012 — monetização modular (28/11/2026)
Fundador define assinatura acessível como entrada e expansão por upsells/módulos, pacotes e serviços, com proteção de custos. D011 permanece: CRM de conversas exclusivo Business. Portfólio, preços e margens hipotéticos em docs/13-upsells-monetizacao.md; não são oferta definitiva. Instrumentar entitlements, ledger, custo por tenant e limites antes de vender. Nenhuma implementação ou cobrança real.

## D013 — administração bilateral e fiscal (28/11/2026)
Requisito do fundador: CRM/backoffice interno Fluy e painel administrativo do contratante. Documentos 14–16 publicados. Separar CRM interno de CRM de conversas Business (D011), distinguir faturamento SaaS e prestação de serviço do assinante. NFS-e própria obrigatória quando aplicável, independente de plano; módulo de emissão do assinante opcional após validação fiscal/técnica. Simples ME/EPP Emissor Nacional desde 01/11/2026 (Res. 191/2026); certificado/API, regime, competência, custos e reforma 2027 pendentes de contador/homologação. P0 admin básico e trilha; antes de cobrança real, billing, fiscal e conciliação; depois módulo fiscal cliente. Nenhuma conta, certificado, cobrança, emissão ou teste realizado.

## D014 — visão central do produto (28/11/2026)
Fundador define foco no microempreendedor brasileiro, acompanhamento e entendimento do crescimento, automações para autônomos e empresas maiores, agendamento WhatsApp como porta de entrada. Visão e jornada em docs/17-visao-posicionamento.md. D011–D013 preservadas. Próximo: curadoria UX end-to-end, diagnóstico clínica, viabilidade Meta e escopo consolidado; nenhum código ou teste realizado.

## D015 — expansão a vendedores de produtos (28/11/2026)
Fundador propõe incluir comércio; visão ampliada para serviços, produtos e híbridos. Segunda entrada proposta: pedidos/vendas WhatsApp, após validação do agendamento. Evidência Sebrae comércio 28,1% CNPJ pequenos ativos dez/2025. Doc 18 detalha catálogo, estoque transacional, pedidos, fiscal distinto, upsells e gates. Pesquisa de comércio, entrevistas, spike Meta e homologação fiscal pendentes. Nenhum código/teste. Preservar piloto estética e CRM Business exclusivo.

## D016 — gestão integrada e evolução guiada (28/11/2026)
Fundador esclarece produtos e serviços combináveis, orientação para entender métricas e agir/crescer; público micro a médio, grande porte futuro. Fiscal do assinante pós-lançamento, não obrigações próprias. Proposta: comércio básico integrado no lançamento, automação de pedidos avançada depois de validar; não impor segmentação ou segunda assinatura. Doc 19 detalha playbooks, métricas, gates. Substitui segmentação/faseamento comercial anterior onde conflitante. Nenhum código/teste.

## D017 — flexibilidade operacional e monetização (28/11/2026)
Fundador requer agendas separadas e personalizáveis, reuniões e recursos compartilhados; registro financeiro por qualquer meio/canal sem integração obrigatória; equilíbrio entre valor do plano pago e upsells. Doc 20 detalha recursos transacionais, agendas/visões, recebimentos manuais e conciliação, entitlements e gates. Preços/limites e faseamento fino propostos, não aprovados. Nenhuma implementação/teste.

## D018 — nuances de banho e tosa (28/11/2026)
Fundador relata competências e escalas individuais, preferência por profissional e múltiplos pets simultâneos com profissionais diferentes. Doc 21 registra matriz elegibilidade, preferências por beneficiário/serviço, modos conjunto/simultâneo/sequencial, hold e commit atômicos, exceções e validação. Arquitetura preparada desde fundação; automação conjunta antes do piloto veterinário quando testada. Nenhum código/teste.

## D019 — regras condicionais universais (28/11/2026)
Fundador esclarece motor não limitado a pet: duração conforme atributos (ex. raça/porte, 30/60/120 min). Doc 22 especifica atributos tipados, regras versionadas, precedência explícita, fallback seguro, resolução antes de slots, snapshot/commit e testes em segmentos diferentes. P0 duração condicional básica proposta; avançado conforme validação. Nenhum código/teste.

## D020 — jornada, liderança, identidade e pendências (28/11/2026)
Fundador requer templates editáveis, jornada clara ao consumidor, líderes de agenda, CPF para cadastro unificado, alertas e pendências duráveis. Doc 23 detalha fluxo, papéis, ausência, CPF opcional conforme finalidade e sem autenticação por CPF, ficha 360, tarefas e cobrança segura. CRM inbox exclusivo Business, app/Web original não exibe nossos alertas nativamente. Nenhum código/teste; UX e privacidade a validar.
