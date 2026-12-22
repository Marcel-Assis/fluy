# Curadoria 05/09 — Governança, decisões e riscos (v0.1)
## Registro de decisões
D001 nome Fluy decidido pelo fundador; proteção marca/INPI, domínio e lojas pendentes, não renomear automaticamente. D002 repositório privado fonte oficial. D003 piloto estética antes de veterinária. D004 API oficial e coexistência obrigatória para número atual. D005 não duplicar reservas: invariantes DB + transações, hold e idempotência. D006 UX simples com personalização progressiva. D007 lista de espera e métricas de receita no núcleo. D008 determinístico primeiro, IA opcional. D009 arquitetura multi-tenant e PWA proposta, confirmar spike. D010 preço e metas são hipóteses, não decisão final comercial. D011 (28/11/2026, fundador): CRM de conversas e multiatendimento exclusivos da oferta empresarial com maior preço e suporte individualizado; agenda, cadastro/histórico de clientes, automações e Coexistence continuam na oferta acessível. Substitui propostas anteriores de inbox no plano individual. Preços, assentos e SLAs ainda hipóteses.
## LGPD
Fonte: https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte ; https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022 . Consultadas 2026-11-28. Mapear controlador/operador por finalidade e suboperadores, contratos, base legal, aviso, registro de operações, retenção, exportação/correção/exclusão, atendimento ao titular, incidentes, transferência internacional, autorização de marketing e opt-out. Evitar dados clínicos e anamnese no MVP, inclusive mensagens sensíveis; limitar acesso, minimizar logs, não versionar dados reais. Avaliar legislação e assessor jurídico antes de produção comercial.
## Riscos
| ID | Risco | Mitigação / gate |
|---|---|---|
| R01 | Meta não aprovar Tech Provider/Coexistence | iniciar cedo, número separado, parceiro oficial se necessário, não tocar principal |
| R02 | Perda de acesso/dispositivos da clínica | checklist oficial, autorização, rollback testado |
| R03 | Dupla confirmação | restrições DB, transações, concorrência testada |
| R04 | Bloqueio por política/qualidade | opt-in, templates, limites, monitorar status, pausa |
| R05 | Custos variáveis/marketing | cobrança direta, ledger e caps, não prometer ilimitado |
| R06 | Vazamento entre tenants | RLS, chaves compostas, teste de isolamento |
| R07 | Suporte inviável a preço baixo | separar autosserviço comum de Business assistido; medir custo/hora, capacidade, margem e SLA; não prometer suporte ilimitado |
| R08 | Mercado saturado | testar proposta e disposição a pagar; não afirmar exclusividade |
| R09 | Marca Fluy colidir | busca de anterioridade INPI 9/42 e assessoria, manter nome decidido; risco não resolvido |
| R10 | Agenda antiga inconsistente | migração/reconciliação e fonte única |
| R11 | Promessas clínicas/IA | escopo administrativo e transferência humana |
| R12 | Pesquisa perdida ou desatualizada | indexar documentos, fontes datadas e atualizar estado por lote |
Todos abertos; nenhum risco validado/encerrado ainda.
D012 (28/11/2026, fundador): assinatura acessível porta de entrada; receita adicional por módulos, pacotes e serviços, com limites e proteção financeira. Preços, franquias e margens ainda hipóteses. R13: margem negativa, abuso, chargebacks, FX e suporte; mitigar com telemetria, orçamento, preço sustentável, créditos pré-autorizados e testes de carga; risco aberto.

D013: administração bilateral e fiscal, CRM interno independente, segregação por emissor e titular; R14 exposição de dados via admin, mitigar com RBAC/MFA/acesso excepcional auditado; R15 erro fiscal/duplicidade/certificado, mitigar com contador, homologação, idempotência e vault. Riscos abertos. Ver docs/14–16.

D014 (28/11/2026, fundador): foco microempreendedor brasileiro, extensível a empresas maiores; automações e acompanhamento do crescimento; porta de entrada agendamento automático WhatsApp. R16: dispersão de escopo/ERP, mitigar com piloto, gates e priorização por valor. Risco aberto.

D015: ampliar público a vendedores de produtos e híbridos, sem alterar foco inicial agendamento. R17: sobrevenda, catálogo desatualizado e erro fiscal comércio; mitigar com estoque transacional, confirmação de preço, reconciliação, validação Meta e contador/SEFAZ. Risco aberto. Ver docs/18-comercio-produtos.md.

D016: produtos/serviços combináveis, gestão orientada para crescimento, automação fiscal assinante pós-lançamento. R18 recomendações imprecisas/dupla contagem, mitigar com métricas auditáveis, dados faltantes, regras explicáveis e ação autorizada. Risco aberto. Ver docs/19-gestao-evolucao.md.

D017: agendas personalizáveis e compartilhamento seguro de recursos, financeiro independente de integração, equilíbrio comercial. R19 conflitos entre calendários/dupla receita e margem negativa por capacidade: mitigar com alocação transacional, ledger, conciliação, métricas e entitlements. Risco aberto. Ver docs/20-personalizacao-financeiro-multicanal.md.

D018: competência, disponibilidade, preferências e reservas conjuntas; R20 reserva incompatível ou parcial involuntária, mitigar com regras explícitas, transações atômicas, aceite para alternativas, teste concorrente e handoff. Risco aberto.

D019: regras condicionais universais, banho e tosa apenas exemplo. R21 regra ambígua/duração incorreta ou especialização rígida: mitigar com atributos tipados, precedência, simulador, snapshot, revalidação e handoff. Risco aberto.

D020: jornadas, liderança delegada, identidade e pendências. R22 exposição/merge incorreto CPF e histórico; R23 pendência perdida ou cobrança indevida; mitigar com minimização, identidade verificada, isolamento, auditoria, reconciliação e tarefa durável. Riscos abertos.

## D021 e D022 — 02/12/2026
D021: fundador aprovou piloto reduzido agenda + WhatsApp Flows, determinístico, sem CRM inbox ou demais domínios comerciais. Substitui prioridades anteriores de piloto conflitantes, não elimina visão posterior. D022: repositório temporariamente público, substitui D002 somente quanto à visibilidade; fonte de verdade permanece Git. R24 exposição pública de código, segredos/dados e workflow não confiável: somente sintéticos, revisar diffs/logs, não executar PR externo com segredo, rotação imediata em incidente. Tornar privado depois não desfaz exposição. Ver docs/mvp/decisoes.md. Nenhum teste ou produção autorizado por essa decisão.

D023 (03/12/2026): aceite profissional obrigatório antes de confirmação de pedido Flow no piloto; recusa devolve seleção alternativa ao cliente. R25: hold indefinido, decisão não autorizada/tardia, mensagem perdida ou dupla confirmação; mitigar com TTL, identidade verificada, tokens vinculados, transação, outbox, painel de pendências e testes concorrentes. Ver docs/mvp/aprovacao-profissional.md. Risco aberto, sem implementação.

## D024 a D026 — 22/12/2026
Central de exames como primeiro produto, acesso do tutor por link no WhatsApp e construção neste repositório. Texto completo em [mvp/decisoes.md](mvp/decisoes.md). D003 deixa de definir a ordem dos pilotos. A regra de evitar dados clínicos no MVP valia para a agenda: na central de exames, laudos e imagens são o próprio produto e devem ser tratados como confidenciais.

| ID | Risco | Mitigação |
|---|---|---|
| R26 | Link enviado ao celular errado ou repassado expõe exames | conferência do número, validade, cancelamento, registro de acessos, prévia sem dados |
| R27 | Arquivo malicioso enviado como laudo ou imagem | verificação antes de publicar (P029), armazenamento privado, só equipe autenticada envia |
| R28 | Código trazido sem revisão carrega complexidade ou falhas | migração por etapas, com testes e lista do que fica para trás |

Riscos abertos.
