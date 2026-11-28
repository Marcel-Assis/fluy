# Produto — requisitos incrementais e estratégia de módulos (lote 02)
Aprovado pelo fundador: incluir CRM multiusuário/multissetorial e preservar WhatsApp Web; execução proposta abaixo, ainda sem validação empírica.
## Requisitos e aceites
| ID | prioridade | requisito | aceite |
|---|---|---|---|
| F01 | P0 | Agenda manual e automática única | conflito de recurso exclusivo rejeitado atomicamente; alternativas ao cliente |
| F02 | P0 | Configuração serviços, equipe, disponibilidade, recursos | solo não vê campos supérfluos; alteração não invalida reserva existente silenciosamente |
| F03 | P0 | Coexistence + Web | teste em número separado, reconectar Web, app opera normalmente, limitações e rollback documentados |
| F04 | P0 | Inbox básico | conversa e cliente vinculados; assumir, responder, pausar, resolver; falhas de envio visíveis |
| F05 | P0 | Lista de espera | cancelamento gera oferta compatível, expiração e próxima oferta; aceite atômico e opt-out |
| F06 | P0 | CRM mínimo | dedup contato por tenant/identificador, histórico, agendamento no contexto, tags |
| F07 | P0 | Notificações | push novo registro, cancelamento/pendência; WhatsApp opcional e custo explícito |
| F08 | P0 | Lembrete e confirmação | templates aprovados, cancelar/remarcar sem humano quando elegível |
| F09 | P0 | Configuração automação | texto, menu, horário, handoff, simulador, kill switch, versionamento |
| F10 | P0 | Custos/saúde integração | janela, consumo estimado/real distinguido, limite e alerta, erro e reconexão |
| F11 | P1 | Setores, papéis e filas | isolamento de setor testado, atribuição atômica, transferência com contexto |
| F12 | P1 | Produtividade inbox | notas privadas, respostas rápidas, filtros, presença, SLA, atribuição round-robin opcional |
| F13 | P1 | Funil e oportunidades | interessado -> qualificado -> agendado -> realizado/perdido; etapas editáveis, não duplicar conversão |
| F14 | P1 | Recorrência e retorno | recorrência respeita conflitos; lembrete de retorno consentido, cooldown |
| F15 | P1 | Sinal Pix e pacotes | confirmar por webhook autenticado, idempotência, política de estorno, sem confundir pago com realizado |
| F16 | P1 | Relatórios | receita prevista, paga e recuperada separadas; ocupação por recurso, origem, atendimento e custo |
| F17 | P1 | Onboarding autosserviço | configuração solo em <=5min excluindo Meta como hipótese; testar antes de prometer |
| F18 | P1 | Link público e import/export | mesmos invariantes de agenda; CSV preview, dedup e exportação autorizada |
| F19 | P2 | Veterinária | tutor/animal, triagem administrativa e emergência para humano, interoperabilidade |
| F20 | P2 | Fidelidade, indicação, integrações | autorização e métricas; IA só com avaliação e limites |
## Modos de uso
Solo: Hoje, Agenda, Clientes, Conversas, Mais; setor padrão invisível; sem cobrança por agendamento. Equipe: visibilidade de filas, supervisão e papéis. Atendimento sem agenda (futuro validável): desativar agenda e oferecer inbox/funil, sem bifurcar código.
## Regras de UX
Ações contextuais (agendar pela conversa, enviar confirmação pós-commit, reagendar pela agenda), sem cadastrar cliente duas vezes. Exibir janela API e custo quando relevante; não exigir escolha de funcionário quando só um. Alertas acionáveis agrupados; não notificar cada mensagem por padrão. Distinguir estados: bot ativo, humano assumiu, mensagem externa, integração indisponível. Sem afirmar que Fluy espelha 100% do Web. Nenhuma troca de canal obrigatória. P0 básico de setores invisíveis no modelo; UI avançada P1 antes da veterinária.
## Validação comercial
Preço R$39,90/69,90 ainda hipótese; diferenciar assento de atendente e profissional agendável. Não travar recursos de segurança ou portabilidade. Testar 3 cenários: agenda manual + link; automação + Web coexistente; central Fluy com equipe. Oferecer estimativa de custo total e preferência de canal, nunca vender mensagens como ilimitadas. Testar CAC orgânico, tempo suporte, disposição a pagar e churn antes de escalar aquisição.
## Próximo lote
Aprofundar UX com jornadas de cliente/operador/dono, exceções e wireframes; plano de formalização e prova Meta; questionário de diagnóstico clínica; modelagem e critérios técnicos. Não iniciar código antes de aprovar núcleo e gates.
