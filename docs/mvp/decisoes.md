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

## D024 a D026 — decisões do fundador (22/12/2026)
| ID | Decisão | Substitui |
|---|---|---|
| D024 | Começar por uma única ferramenta: a central de exames para clínicas, com piloto em uma clínica veterinária. | D003 (estética antes de veterinária) e a prioridade de D021/D023, que ficam para o módulo de agenda |
| D025 | O tutor entra por link enviado no WhatsApp; a equipe informa só o celular. Até o WhatsApp do Fluy existir, a recepção envia a mensagem pronta. | no `central-exames`, a entrada por CPF e senha sem telefone (lote 13D) |
| D026 | Construir a partir deste repositório. O `central-exames` é fonte do que vale aproveitar. | desenvolvimento separado no `central-exames` |
| D027 (24/12/2026) | O tutor entra sozinho no site com o WhatsApp e o CPF; a equipe não envia mensagens. O registro pede só WhatsApp, CPF e pet, além do tipo de exame. Risco informado ao fundador: CPF não é segredo, e quem souber os dois dados vê os exames. | D025 como caminho principal, e a parte de P026 e D020 que descartava o CPF como senha |
| D028 (24/12/2026) | O CPF vale só no primeiro acesso: o tutor cria uma senha de 6 números e passa a entrar com WhatsApp e senha. A equipe não gera nem envia nada; se ele esquecer, a recepção libera e ele cria outra. | D027, na parte do CPF como senha permanente |
| D029 (24/12/2026) | Sem verificação em duas etapas para a equipe. Domínio, Supabase pago e Cloudflare paga ficam para depois; o repositório fica público até a central de exames estar pronta para uso. | P030, e confirma P032 |

O fundador também pediu que a arquitetura do repositório considere vários módulos; a resposta é a proposta P025.

## P025 a P032 — propostas e pendências (22/12/2026)
| ID | Estado | Proposta |
|---|---|---|
| P025 | Aprovada pelo fundador em 22/12/2026 | Núcleo comum e módulos em um só produto. [Detalhes](../arquitetura-modulos.md). |
| P026 | Proposta técnica | Celular como contato principal, CPF opcional e nunca usado como senha, conforme D020. Regras do link em [exames](../exames/README.md#acesso-do-tutor-por-link-d025). |
| P027 | Proposta técnica | Trazer só o que serve e reescrever o banco em uma versão inicial limpa. [Plano](../exames/migracao.md). |
| P028 | Proposta técnica | Imagens como anexos do exame, separadas do laudo, que continua com uma versão vigente. |
| P029 | Decidida pelo fundador em 22/12/2026: só conferir o formato | Arquivos entram só pela equipe com login, com checagem de formato e sem antivírus, assumindo o risco. Análise anterior: na origem, o envio de laudos está bloqueado na Cloudflare porque o antivírus não roda no Worker. Recomendação: executá-lo em Cloudflare Containers, que exige o plano Workers Paid, a partir de US$ 5/mês mais uso excedente ([preços](https://developers.cloudflare.com/containers/platform/pricing/), consultado em 22/12/2026). Falta testar tempo e memória. Alternativa sem esse custo: aceitar arquivos só da equipe autenticada, com checagem de formato e sem antivírus, assumindo o risco. Nada será contratado sem autorização. |
| P030 | Proposta de uso | Manter a sessão da equipe em aparelho confiável, com verificação em duas etapas. Na origem, recarregar a página exige senha e código de novo. |
| P031 | Aprovado pelo fundador em 22/12/2026 | Resumo diário por e-mail ao médico com exames atrasados e que vencem no dia, e à administração com os atrasados da equipe. Pronto, sem envio real até haver domínio. |
| P032 | Decidida pelo fundador em 22/12/2026: depois dos testes e do desenvolvimento inicial | Ele mesmo faz a mudança; lembrar antes do primeiro exame real. Até lá, nada de nome de cliente, chaves ou acessos aqui. Proposta original: tornar privados os dois repositórios, hoje públicos (D022). Expõem estratégia e detalhes de segurança. Antes, conferir o efeito nos minutos de CI. Tornar privado não apaga cópias já feitas. |
