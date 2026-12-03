# Meta, operação e custos
Baseline de planejamento 2026-12-02. A integração comercial é o principal risco. Não há aprovação, credenciais, número ou teste confirmado. Nunca conectar número principal sem gates e autorização explícita da clínica; exclusivamente API oficial.

## Rotas de viabilidade
C (primeiro): ambiente de desenvolvimento e número de teste/segundo número autorizado, propriedade dos ativos definida; testar Cloud API e Flow dinâmico sem interferir no atendimento. A: habilitação própria como Tech Provider, verificação empresarial/App Review e onboarding oficial; requisito documental brasileiro e possibilidade sem CNPJ não comprovados. B: parceiro oficial compatível com Coexistence, Flows com endpoint próprio, webhooks, templates, billing transparente, titularidade WABA da clínica, exportação e saída/migração. Não contratar sem autorização. Se bloqueado, agenda manual e teste isolado; não improvisar API não oficial.
Coexistence não é sinônimo de Flows: primeiro mantém app/Cloud API compatíveis no mesmo número; segundo oferece formulários. Confirmar elegibilidade, dispositivos vinculados/Web, histórico, grupos/listas, eco humano, limitações e rollback em documentação vigente e teste. Docs anteriores divergem entre Embedded Signup v4/v5: não fixar versão até verificar a versão suportada e registrar fonte. Permissões previstas whatsapp_business_messaging e whatsapp_business_management; confirmar escopos adicionais, review e business verification. Não prometer aprovação ou prazo.

## Checklist de integração (estado: pendente)
1. Fundador: conta Meta for Developers, portfólio empresarial, app WhatsApp, número de teste, destinatários permitidos; definir proprietário de ativos; verificar formalização/parceiro.
2. IA/engenharia: adaptador Graph API versionado, validação GET challenge e POST assinatura, persistência dedup/ack rápido, processamento ordenado por sessão, status e falhas; configuração só por secrets.
3. Fundador com orientação: cadastrar callback HTTPS, subscriptions, credenciais em ambiente seguro, chave pública de Flow, método de pagamento quando necessário; nunca enviar segredo por chat ou Git.
4. IA: Flow JSON validado, data exchange dinâmico, sessão vinculada à conexão, identidade, ação e validade; token opaco não contém PII. Validar assinatura sobre corpo bruto e criptografia RSA-OAEP/AES-GCM segundo protocolo vigente, IV/response conforme especificação, tratamento de erros e health/ping. Testar adulteração, sessão expirada, replay, perda de resposta após commit, versões e limites de telas. Prova com cliente WhatsApp real de teste; não confundir mock com homologação.
5. IA prepara templates utilitários de confirmação/lembrete, versão e idioma; fundador cadastra/submete quando necessário. Respeitar categorias, janela de atendimento, permissões e opt-out; não enviar marketing.
6. Fundador: documentos empresariais, vídeo de revisão, submissão, aceite de cobrança. Meta/parceiro: aprovação e habilitação; clínica: autorização e validação de número. Nenhuma aprovação presumida.
7. Teste número secundário: Business/app/Web, handoff, echo, envio/recebimento, status, falhas, template, quota e rollback. Só então preparar número principal; registrar consentimento e checklist fora do Git público.

## Operação e falhas
Meta indisponível -> agenda manual continua; Flow falha -> humano; banco indisponível -> fail closed para novas reservas, sem confirmação offline. Contingência com exportação/snapshot protegido somente leitura, anotações manuais reconciliadas antes de reativar automação. Token inválido -> pausa e alerta. Falha no envio -> status visível, retry limitado com backoff/jitter, expiração e fila de erro; não repetir envio ambíguo sem reconciliação. Cancelamento/remarcação invalida job antigo; verificar versão/status/consentimento imediatamente antes de enviar. Kill switch por tenant/canal/conversa e rollback de deploy sem perder agenda. Alertas operacionais e canal responsável; backups protegidos e restore ensaiado. Bloqueio por orçamento não elimina registros nem impede ações críticas.

## Custos (hipóteses da análise anterior, não tarifas verificadas nesta rodada)
Desenvolvimento potencialmente gratuito se quotas disponíveis. Supabase Pro referência US$25/mês, Workers Paid US$5/mês, Pages/GitHub runners padrão de repo público potencialmente gratuitos, domínio estimado R$40–100/ano; impostos, câmbio, compute adicional, backups independentes e parceiro não incluídos. Confirmar quotas compartilhadas e pausas do plano free, limites CPU/crypto, cron, build e tráfego. Não contratar nem criar recursos pagos sem autorização. Infra paga sugerida para uso real, não garantia de SLA.
Modelo ilustrativo anterior (2026-12-02): franquia suposta de 1.000 mensagens de serviço/número/mês, R$0,035 por excedente e por utilitária, marketing R$0,3217. **Revalidar tabela oficial, moeda, categorias, janela, franquia, regras de Coexistence, exceções, status de entrega e taxas do parceiro antes de usar valores comercialmente.** Não tratar essa hipótese como tarifa atual garantida. Mensagens recebidas e uso direto do aplicativo são tratados como sem tarifa API no modelo, sujeitos a termos vigentes. Flow data exchange não é nova mensagem de chat; confirmar regras do provedor.
Fórmula ilustrativa: 0,035 × (max(0, agendamentos × mensagens_serviço + outras_respostas − 1000) + agendamentos × utilitárias). Duas de serviço + uma utilitária e sem extras: 100=R$3,50; 200=R$7; 300=R$10,50; 500=R$17,50; 750=R$43,75; 1000=R$70; 2000=R$175. Para 200, infra US$30 a câmbio hipotético R$5,50 + domínio R$5/mês + Meta R$7 = R$177/mês, sem parceiro/impostos. Zero IA. Não cobrar clientes automaticamente. Ledger por tenant/número, categoria, tarifa versionada, estimado/entregue/faturado, reserva atômica de orçamento, alertas 50/80/100% propostos; não garantir teto exato por atraso de dados. Medir custo real antes de precificar.

## Diagnóstico e configuração clínica (fora do Git público)
Catálogo, preços/duração/buffers, profissionais/habilitação/expediente, salas/equipamentos, pausas/feriados, restrições clínicas e avaliação prévia, antecedência, cancelamento/atraso, agenda atual e compromissos futuros, volume e faltas baseline, mensagens/dispositivos/recursos usados, consentimento e titularidade. Registrar apenas situação agregada e bloqueios no estado público. Conciliar agenda futura e treinar responsável antes de ativar. Não importar histórico ou contatos sem finalidade e autorização.

## Links oficiais (revalidar na fase de prova)
- https://developers.facebook.com/apps/
- https://business.facebook.com/
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers
- https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/changelog/
- https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- https://supabase.com/pricing
- https://developers.cloudflare.com/workers/platform/pricing/
- https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions
Fontes de referência, não evidência de execução. Registrar data, URL exata, versão, trecho interpretado e limitações de cada verificação futura.

## D023 — aprovação por WhatsApp
Acrescentar destinatário profissional autorizado e separado do número comercial, templates com botões Aceitar/Recusar e convite para novo Flow ao cliente, janelas independentes, opt-in conforme política, classificação/aprovação/tarifas a validar. Não presumir template aprovado. Painel alternativo e falhas visíveis. Testar aceite/recusa/callback tardio e retomada de Flow no sandbox. Modelo de custo anterior exclui notificações profissionais e novas tentativas; medir custo por solicitação e reserva confirmada. Ver [D023](aprovacao-profissional.md).
