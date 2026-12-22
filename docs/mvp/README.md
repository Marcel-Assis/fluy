# Fluy 0.1 — especificação vigente do piloto

> **22/12/2026, D024:** a agenda deixou de ser o primeiro produto. Esta especificação fica preservada para o módulo de agenda. Prioridade atual: [central de exames](../exames/README.md).

Data: 2026-12-02. D021: fundador aprovou iniciar com WhatsApp Flows + agenda integrada, sem IA e sem CRM de conversas. D022: documentação orientada a IAs e repositório temporariamente público para reduzir custo de CI. O escopo detalhado abaixo é baseline de planejamento, sujeito a diagnóstico e mudanças registradas; não implica homologação ou autorização de produção.

## Ordem de leitura
1. [Estado vivo](../../PROJECT_STATE.md) — única fonte de verdade para progresso, bloqueios e próxima ação.
2. [Escopo e requisitos](requisitos.md) — baseline funcional e aceite.
3. [Arquitetura](arquitetura.md) — modelo de dados, contratos, invariantes e segurança.
4. [Meta e implantação](meta-operacao.md) — prova de conceito, etapas manuais, contingência e custos.
5. [Execução e qualidade](execucao.md) — lotes, esforço, gates, testes e métricas.
6. [Decisões](decisoes.md) — mudanças, precedência e pendências.
Leia também AGENTS.md e o ROADMAP.md na raiz. Os documentos 01–23 preservam visão de produto, hipóteses e decisões históricas. Para o piloto 0.1, este diretório prevalece em prioridades conflitantes; invariantes de segurança anteriores permanecem. Não antecipar comércio, financeiro, campanhas, lista de espera, grupos de reservas, motor de regras avançado, CRM, billing ou IA sem nova decisão. Preparar extensibilidade sem implementar funcionalidades futuras.

## Estado
Somente documentação. Nenhum código, infraestrutura, aprovação, teste de integração, ligação com número real ou deploy comprovado. Não armazenar dados reais da clínica, clientes, identificadores de contas ou segredos no Git público.

## D023 — atualização vigente 03/12/2026
[Especificação de aprovação profissional](aprovacao-profissional.md) é obrigatória e prevalece sobre menções anteriores a confirmação imediata pelo Flow. Solicitação pendente não é compromisso confirmado. [Visão completa](../VISAO-FLUY.md).
