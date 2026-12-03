# Plano de execução 0.1
Planejamento 2026-12-02. PROJECT_STATE.md é o único documento vivo de progresso; este é backlog/gates, não duplicar status em vários arquivos. Atualizar critérios e estimativas se houver mudança de estratégia.

| Lote | Esforço de engenharia | Entregáveis e gate |
|---|---:|---|
| 00 Prova de conceito | 8–12h | documentos versionados; checar quotas e acesso; Meta dev, primeira mensagem teste, Flow simples e criptografado consultando endpoint; reserva sintética persistida. Separar sandbox de aprovação comercial. |
| 01 Fundação | 12–18h | scaffold TS/React, design system mínimo, Auth/RLS, migrations, CI econômica, deploy dev, isolamento, secrets, testes auth/tenant. |
| 02 Agenda | 18–26h | CRUD essencial, disponibilidade, alocações, recursos quando necessários, concorrência, calendário dia/semana, clientes, bloqueios e remarcação. Agenda utilizável sem Meta. |
| 03 WhatsApp | 12–18h | adaptador, webhook, identidade, menu, Flow dinâmico, criptografia e handoff; reserva teste ponta a ponta. |
| 04 Automações | 10–15h | confirmações, lembretes, gestão de reservas, fila, falhas, consumo e métricas básicas. |
| 05 Qualidade | 12–18h | testes concorrentes Postgres, RLS, E2E críticos, falhas, restore, LGPD, revisão e runbook; critérios de aceite demonstrados em staging. |
| 06 Implantação | 8–13h | autorização, conexão elegível, configuração real, conciliar compromissos, treinamento, piloto limitado e ajustes iniciais. |
| Total | 80–120h | centro 100h, não medido; não inclui espera externa. |

Faixas são estimativas de esforço humano/engenharia assistida, não horas de processamento autônomo de IA. Prazo de referência 3–6 semanas com 20–30 h/semana e aprovações favoráveis, 6–10+ se bloqueios. Reestimar após spike. A fundação/agenda pode avançar enquanto aprovação comercial está pendente. Frentes A backend, B frontend, C Meta, D operação/testes; definir contratos, evitar mudanças concorrentes nas mesmas migrações/arquivos, usar branches quando útil e integrar por lotes. Não prometer execução em background.

## Responsabilidades manuais (estimativa central)
| Grupo | Responsável | Ações | Minutos |
|---|---|---|---:|
| Infra | fundador/IA conforme acesso | repo (já existe), Supabase independente, Cloudflare, secrets, domínio opcional | 80 (10 já dispensáveis) |
| Meta | fundador | conta/portfólio/app, número teste, verificar rota empresarial, callback/credenciais, pagamento autorizado, vídeo/review | 215 |
| Clínica | fundador + responsável | serviços/preços/duração, horários/regras, recursos, cancelamento, autorização, conciliar agenda | 120 |
| Validação | fundador + clínica | testes controlados, remarcação, dispositivos, treinamento, feedback | 175 |
| Total bruto | | planejamento anterior, antes de descontar repo existente | 590 min (9h50) |

Faixa manual 6–12h, não inclui formalização, espera de revisão, contratação ou retrabalho. IA: arquitetura, documentação, implementação, migrações, testes, análise CI, instruções, PRs, revisão e evidências quando ferramentas disponíveis; humano: autorizações, painéis não acessíveis, segredos, verificação, documentos, pagamento, contato e validação com clínica; Meta/parceiro: aprovações. Sem enviar mensagens reais ou ativar cobrança sem aceite explícito.

## Testes e critérios
Unit: disponibilidade 20–30 cenários, concorrência/reserva 15–25 (DB real), segurança 15–25, webhook 10–15, Flows 15–25, notificações 10–15, identidade 5–10, E2E 8–12, recuperação 5–10. Total indicativo 103–167; cobertura de risco importa mais que contagem. Preservar gate histórico de 100 pedidos simultâneos ao mesmo recurso; apenas um commit confirmado; teste 20 simultâneos como carga normal inicial. Testar buffers, bordas [), fuso, bloqueio, manual vs bot, hold expirado, dois recursos, erro/rollback, remarcação falha, cancelamento concorrente, preferência, preços e configuração alterados. Webhook duplicado/fora de ordem, autenticação e assinatura adulteradas, replay, token expirado, perda de resposta, job antigo, retry e indisponibilidade. RLS com usuários reais de dois tenants; acesso profissional restrito, sessão revogada, grants, secrets, logs e XSS. E2E login, cadastro, agenda, reserva, cancelamento, remarcação, sem vaga, mão humana, mobile e teclado. Restore de dados sintéticos e rollback. Registrar comando, ambiente, SHA, resultados e limitações; não marcar mocks como validação Meta.

## CI pública e custo
GitHub Actions em runners hospedados padrão para repositório público normalmente não consome minutos faturáveis da mesma forma que repo privado; maiores runners, storage/serviços adicionais e mudanças de plano podem gerar custos. Confirmar billing. Não alterar visibilidade por conta própria. workflows com permissions mínimas (contents:read), pin de actions por SHA quando viável, path filters para docs, concurrency cancel-in-progress, caches lockfile, jobs seletivos; não expor secrets a forks, não executar código de PR externo com pull_request_target e secrets. CI rápida por lote: typecheck/unit relevante/build; DB real/integration em checkpoints e alterações de integridade; E2E/suite completa antes de release. Docs-only não roda suite de app. Nunca adiar testes de invariantes críticos apenas para economizar minutos. Nenhuma alteração em workflow neste lote documental.

## Metas (hipóteses, não SLA)
Carga 1.000 reservas/mês por tenant, 20 simultâneas normal, p95 disponibilidade backend <1s, Flow backend <2s, carregamento <3s em rede adequada, disponibilidade objetivo 99,5%, RPO <=24h, RTO <=4h, WCAG 2.2 AA referência. Preservar meta de zero sobreposição e zero acesso cruzado como gates. Medir capacidade/custo/latência em ambiente real; não prometer metas em free tier.
Baseline 2–4 semanas quando possível: elegíveis, iniciados/concluídos sem humano, tempo mediano, faltas entre elegíveis encerrados, satisfação responsável, custos entregue/faturado, horas poupadas com método explícito. Metas propostas: >=70% elegíveis automatizados, mediana <=60s, redução de faltas >=20% relativa, satisfação >=8/10, custo Meta <=R$0,15/reserva. Registrar amostra, denominador e período, sem inferir causalidade. Metas antigas mais ambiciosas permanecem como visão, não critério comercial.

## Gate de piloto
G0 diagnóstico e autorização; G1 agenda autenticada com integridade/isolamento provados; G2 Flow dinâmico no teste e rota comercial validada; G3 conexão autorizada e compatibilidade Business/Web/rollback testada, catálogo e agenda conciliados, operador treinado, privacidade e restore; G4 ativação restrita a serviços elegíveis com operador e kill switch; G5 revisão de métricas/feedback antes de expansão.
Aceite: clínica configura serviços/equipe/horários; painel desktop/mobile; reserva cliente via WhatsApp aparece corretamente; zero dupla ocupação; cliente só cancela/remarca próprios horários; confirmação/lembrete conforme política; humano disponível; falha visível; custo medido; isolamento e restore demonstrados; autorização e documentação de privacidade disponíveis; clínica aprova fluxo. Não publicar produção sem todos os P0 aplicáveis ou mudança explícita e segura.

## Revisão D023 — 03/12/2026
Estimativa adicional 8–15h, total preliminar 88–135h (manual +1–2h, faixa 7–14h), reestimar após L00. L00 prova de botões/template para profissional, correlação e alternativa; L02 alocações pendentes/transições/painel; L03 entrega/callback; L04 expiração/falha/recusa/novo Flow; L05 testes concorrentes e autorização; L06 política e treinamento. Gate P0: aceite válido confirma, recusa libera, alternativa preserva contexto e recalcula, ausência/expiração/cancelamento não confirmam, decisão tardia/duplicada/terceiro rejeitada. Meta de 70% elegíveis sem recepção continua hipótese, com aprovação profissional obrigatória; tempo de preenchimento <=60s separado de espera de aprovação. Ver [D023](aprovacao-profissional.md).
