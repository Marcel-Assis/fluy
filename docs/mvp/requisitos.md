# Requisitos do piloto 0.1
Baseline 2026-12-02. P0 = necessário antes de atendimento automatizado real; P1 = simplificável/adiável mediante decisão registrada. Escopo de uma clínica de estética, uma unidade inicialmente, múltiplos profissionais; esquema multi-tenant. Não assumir quantidade de profissionais, preços ou regras reais. Toda configuração deve ser validada com a clínica.

| ID | Prioridade | Requisito e critério de aceite |
|---|---|---|
| RF01 | P0 | Configuração: nome, contato, fuso IANA, expediente, feriados, antecedência mínima/máxima, política de cancelamento, flags de automação e lembretes; alteração validada e auditada. |
| RF02 | P0 | Catálogo: nome, descrição curta, preço em centavos ou não divulgado, duração, preparação e buffer posterior, elegibilidade por profissional, necessidade de avaliação prévia, ativo/publicável; histórico preservado; serviço restrito vai para humano/avaliação. |
| RF03 | P0 | Equipe: cadastro, vínculo a serviços, expediente semanal, pausas, folgas/ausências, bloqueios, desativação, escolha explícita ou qualquer profissional; ausência sinaliza atendimentos afetados e não cancela silenciosamente. |
| RF04 | P0 | Agenda diária/semanal por profissional, filtros, pesquisa, agendamento manual/WhatsApp na mesma fonte, bloqueios, cancelar, reagendar, chegada/conclusão/falta, origem, atualização entre dispositivos; exportação de compromissos sob autorização. |
| RF05 | P0 | Motor de disponibilidade: interseção de expediente clínica/profissional, duração/buffers, bloqueios, recursos exclusivos (sala/equipamento quando necessário), antecedência, reservas; confirmação transacional sem dupla ocupação. Grade 15 min inicialmente configurável; ausência de vaga oferece alternativas sem trocar preferência sem aceite. |
| RF06 | P0 | Atendimento determinístico: menu Agendar/Meus agendamentos/Atendente; intenções explícitas e palavras-chave limitadas; informações simples de endereço, serviços e expediente; sem spam de menu, fallback humano, pausa por conversa e kill switch. |
| RF07 | P0 | Flow novo agendamento: procedimento -> profissional/qualquer -> data/hora -> nome/identificação -> revisão/política -> confirmar; opções dinâmicas, sessão expira, revalidar antes do commit, mensagem de sucesso só depois do commit. Flow gestão: listar apenas reservas próprias futuras -> detalhes/cancelar/reagendar -> confirmar operação. |
| RF08 | P0 | Cadastro mínimo: ID interno, identidade WhatsApp externa escopada, nome, telefone quando disponível/necessário, e-mail opcional, histórico e preferências; CPF não solicitado. Não unir por nome; contas compartilhadas exigem identificação do beneficiário e verificação humana quando ambíguo; não revelar dados de terceiros. |
| RF09 | P0 | Confirmação e lembrete configurável (default proposto 24h), resposta confirmar presença/cancelar/reagendar; respeitar política, opt-out, templates; atualizar/remover jobs quando muda reserva; falhas visíveis. Confirmação de presença é atributo independente do estado. |
| RF10 | P1 | Indicadores simples: agendamentos por origem, automação, faltas, tempo estimado poupado com método explícito, custo estimado vs faturado; sem dados fictícios em produção. |
| RF11 | P0 | Login e papéis proprietário, recepção, profissional; acesso restrito ao tenant e escopo do profissional; proprietário configura equipe/serviços/conexão/custos; recepção gerencia agenda e clientes; profissional somente seus atendimentos, bloqueios próprios e dados mínimos vinculados. |
| RF12 | P0 | Consumo por empresa/número, limite de automações não essenciais, alertas propostos 50/80/100%, nunca bloquear cancelamento, agenda, segurança ou handoff; limites estimativos, reconciliação de cobrança. |
| RF13 | P0 | Auditoria, exportação, backup e restore ensaiado; contingência e isolamento de empresas; políticas de privacidade/retencão e canal para direitos dos titulares. |

## Jornadas e exceções
- Recepção: abre Hoje -> vê próximo atendimento/pendência -> cria reserva -> escolhe cliente, serviço, profissional e horário -> confirma; pode bloquear expediente, reagendar sem perder reserva antiga, registrar chegada, conclusão ou falta. Bloqueio que afeta reserva existente exige resolução explícita.
- Cliente: inicia conversa ou usa menu -> Flow em WhatsApp -> seleção -> revisão -> commit -> confirmação. Se horário esgotar, retornar opções; se Flow não suportado, identidade ambígua, avaliação clínica necessária ou falha, orientar atendimento humano, sem prometer vaga.
- Handoff: manter Business/app/Web quando elegível; não tentar injetar interface no app; detectar eco humano quando disponível, pausar automação e permitir pausa explícita; não responder ao próprio envio; reativação controlada. Sem inbox própria.
- Reagendamento: troca atômica, mantém reserva anterior se nova indisponível. Cancelamento idempotente, motivo opcional, liberar recursos e jobs. Política de prazo é configuração; exceção manual auditada.
- Reserva temporária opcional, TTL proposto 3 min; pode simplificar para confirmar diretamente no commit se UX e concorrência forem validadas. Nunca exibir hold como confirmado. Estados: hold/expirado, agendado, cancelado, compareceu, concluído, não compareceu; remarcação é evento com vínculo/histórico, não perda do original.
- Sem autenticar por CPF, sem aconselhamento clínico, sem anamnese, fotos, diagnóstico ou prontuário. Minimizar nome do procedimento em mensagens se sensível.

## UX
PWA responsiva, cinco áreas: Agenda (Hoje/semana), Clientes, Serviços, Equipe, Ajustes; indicadores no painel e custos em Ajustes. Linguagem simples, hierarquia, contraste, teclado, alvos de toque, estados vazios/carregamento/erro; edição clara, confirmação para operação destrutiva. Sem editor de regras avançado; regras condicionais futuras via configuração tipada, não código hardcoded de estética.

## Fora do 0.1
Inbox/tickets, listas de espera, marketing/grupos, IA, pagamentos, estoque, vendas, financeiro, comissões, fidelidade, prontuário, multi-unidade completa, múltiplos beneficiários simultâneos, motor genérico avançado, apps nativos, assinatura/billing, sincronização calendário externo e onboarding comercial self-service. Preservar D011–D020 como visão posterior. Piloto não é lançamento comercial.

## RF14 — aprovação profissional (D023, P0)
Flow novo cria solicitação pendente com alocação exclusiva provisória; profissional designado recebe mensagem de aprovação, aceita ou recusa; confirmação ao cliente só após aceite válido e commit, recusa/expiração libera recursos e oferece novo Flow sem repetir cadastro. Painel de solicitações pendentes, decisão autorizada, falhas de envio e prazo visíveis. Ver [especificação D023](aprovacao-profissional.md). Prevalece sobre RF04–RF09/jornadas onde implicavam confirmação imediata; estados pendente, recusado e expirado explícitos; prazo configurável, sem autoaceite. Remarcação com aprovação do novo horário preserva anterior até aceite (proposta).
