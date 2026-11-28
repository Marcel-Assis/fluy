# Produto — requisitos incrementais e estratégia de módulos (lote 02)
Aprovado pelo fundador: preservar WhatsApp Web e reservar o CRM de conversas multiusuário/multissetorial à oferta empresarial de maior preço, com suporte individualizado. Cadastro e histórico de clientes e automações de agenda permanecem no produto acessível. Execução proposta abaixo, ainda sem validação empírica.
## Requisitos e aceites
| ID | prioridade | requisito | aceite |
|---|---|---|---|
| F01 | P0 | Agenda manual e automática única | conflito de recurso exclusivo rejeitado atomicamente; alternativas ao cliente |
| F02 | P0 | Configuração serviços, equipe, disponibilidade, recursos | solo não vê campos supérfluos; alteração não invalida reserva existente silenciosamente |
| F03 | P0 | Coexistence + Web | teste em número separado, reconectar Web, app opera normalmente, limitações e rollback documentados |
| F04 | P1 Business | Inbox de atendimento | conversa e cliente vinculados; assumir, responder, pausar, resolver; falhas de envio visíveis; no P0 comum, handoff e pausa no app/Web, sem inbox própria |
| F05 | P0 | Lista de espera | cancelamento gera oferta compatível, expiração e próxima oferta; aceite atômico e opt-out |
| F06 | P0 comum | Cadastro e histórico de clientes | dedup por tenant/identificador, histórico de serviços/agendamentos, tags; sem caixa de conversas no plano comum |
| F07 | P0 | Notificações | push novo registro, cancelamento/pendência; WhatsApp opcional e custo explícito |
| F08 | P0 | Lembrete e confirmação | templates aprovados, cancelar/remarcar sem humano quando elegível |
| F09 | P0 | Configuração automação | texto, menu, horário, handoff, simulador, kill switch, versionamento |
| F10 | P0 | Custos/saúde integração | janela, consumo estimado/real distinguido, limite e alerta, erro e reconexão |
| F11 | P1 Business | Setores, papéis e filas | isolamento de setor testado, atribuição atômica, transferência com contexto |
| F12 | P1 Business | Produtividade inbox | notas privadas, respostas rápidas, filtros, presença, SLA, atribuição round-robin opcional |
| F13 | P1 Business | Funil e oportunidades | interessado -> qualificado -> agendado -> realizado/perdido; etapas editáveis, não duplicar conversão |
| F14 | P1 | Recorrência e retorno | recorrência respeita conflitos; lembrete de retorno consentido, cooldown |
| F15 | P1 | Sinal Pix e pacotes | confirmar por webhook autenticado, idempotência, política de estorno, sem confundir pago com realizado |
| F16 | P1 | Relatórios | receita prevista, paga e recuperada separadas; ocupação por recurso, origem, atendimento e custo |
| F17 | P1 | Onboarding autosserviço | configuração solo em <=5min excluindo Meta como hipótese; testar antes de prometer |
| F18 | P1 | Link público e import/export | mesmos invariantes de agenda; CSV preview, dedup e exportação autorizada |
| F19 | P2 | Veterinária | tutor/animal, triagem administrativa e emergência para humano, interoperabilidade |
| F20 | P2 | Fidelidade, indicação, integrações | autorização e métricas; IA só com avaliação e limites |
## Modos de uso
Comum: Hoje, Agenda, Clientes, Mais; sem central de conversas, setores ou funil; atendimento humano no app/Web, com aviso de handoff e pausa de automação. Equipes que só precisam de agenda podem usar modalidade de agenda coletiva (hipótese de preço). Business: Conversas, setores, filas, supervisão, papéis e funil. Atendimento sem agenda é hipótese futura Business. Mesma base de código; entitlements por organização validados no backend, não apenas na UI. Segurança, exportação de dados e possibilidade de desligar automação não são extras pagos.
## Regras de UX
Ações contextuais (agendar pela conversa no Business, enviar confirmação pós-commit, reagendar pela agenda), sem cadastrar cliente duas vezes. Exibir janela API e custo quando relevante; não exigir escolha de funcionário quando só um. Alertas acionáveis agrupados; não notificar cada mensagem por padrão. Distinguir estados: bot ativo, humano assumiu, mensagem externa, integração indisponível. Sem afirmar que Fluy espelha 100% do Web. Nenhuma troca de canal obrigatória. Modelo extensível a setores, sem exigir inbox própria no P0; Business validado antes do piloto veterinário.
## Validação comercial
Hipóteses: agenda individual R$39,90, agenda de equipe R$69,90, Business a partir de R$249,90 com escopo de suporte e assentos a validar. Diferenciar assento de atendente e profissional agendável. Não travar recursos de segurança ou portabilidade. Testar 3 cenários: agenda manual + link; automação + Web coexistente; central Fluy com equipe. Oferecer estimativa de custo total e preferência de canal, nunca vender mensagens como ilimitadas. Testar CAC orgânico, tempo suporte, disposição a pagar e churn antes de escalar aquisição.
## Próximo lote
Aprofundar UX com jornadas de cliente/operador/dono, exceções e wireframes; plano de formalização e prova Meta; questionário de diagnóstico clínica; modelagem e critérios técnicos. Não iniciar código antes de aprovar núcleo e gates.

D014: preservar escopo núcleo para prestadores de serviço brasileiros; priorizar agendamento WhatsApp e gestão básica explicável, sem inbox no comum. Módulos e Business crescem com maturidade, não obrigar migração de dados. Ver docs/17-visao-posicionamento.md.

D016: acrescentar F21 catálogo produtos/venda manual/estoque básico integrado (P1 lançamento proposto); F22 financeiro unificado sem dupla contagem (P0/P1); F23 metas, indicadores explicáveis e playbooks (P0/P1); F24 pedidos automatizados avançados (pós-validação); F25 emissão fiscal do contratante (pós-lançamento). Aceites e precedência em docs/19-gestao-evolucao.md.

D017: F26 agendas configuráveis e eventos internos; F27 disponibilidade por recursos compartilhados e visualização consolidada; F28 registro manual multicanal, parcial/misto/parcelado; F29 conciliação, contas e fechamento; F30 entitlements por capacidade e módulos. F26–29 núcleo proposto com evolução avançada; F30 antes de comercializar. Aceites e prioridades em docs/20-personalizacao-financeiro-multicanal.md.

D018: F31 matriz de competências/duração/restrições; F32 horários individuais e exceções; F33 preferências por beneficiário/serviço; F34 reserva conjunta simultânea/sequencial com hold/commit atômico; F35 etapas e janelas logísticas avançadas. Aceites e faseamento em docs/21-agendamento-elegibilidade-grupos.md.

D019: F36 atributos tipados por serviço/beneficiário/objeto; F37 duração condicional; F38 preço/recursos/elegibilidade condicionais; F39 editor/simulador e versionamento com fallback seguro. P0 base genérica e duração, demais conforme piloto; aceites em docs/22-motor-regras-condicionais.md.

D020: F40 templates e publicação guiada; F41 jornada adaptativa do consumidor; F42 liderança/ausências com escopo; F43 identidade/dedup/CPF protegido; F44 ficha 360 e alertas; F45 pendências persistentes e cobrança reconciliada. Aceites e fases em docs/23-jornadas-identidade-pendencias.md.
