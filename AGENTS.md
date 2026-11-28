# Instruções permanentes do Fluy

Leia README.md, PROJECT_STATE.md, ROADMAP.md e docs/INDEX.md antes de trabalhar. O repositório é a fonte de verdade, não o histórico de chats. Não invente conclusões, fontes, resultados de testes ou status de aprovação. Classifique cada item: decisão, evidência, hipótese, pendência ou validado em piloto. Registre URL, data, escopo e limitações de cada evidência. Não substitua documentação anterior sem preservar decisões e histórico.

## Regras inegociáveis
- Nome Fluy definido pelo proprietário; verificação de anterioridade e domínio é pendência comercial, não renomear sem autorização.
- Integração WhatsApp exclusivamente oficial da Meta; Coexistence é condição do piloto com número principal. Nunca remover conta do app, migrar número, conectar produção ou enviar mensagens reais sem autorização explícita da proprietária.
- Agenda transacional, sem dupla confirmação para recurso exclusivo. Horários, bloqueios, holds e reservas manuais usam o mesmo motor. Idempotência, isolamento por empresa, auditoria e testes concorrentes reais obrigatórios.
- UX mobile-first, poucos passos, defaults editáveis, divulgação progressiva, linguagem simples, acessibilidade, possibilidade de intervenção humana.
- Multi-tenant e LGPD desde a fundação. Não versionar credenciais, dados identificáveis, prontuários ou mensagens reais de clientes. Ambientes isolados; mínimo acesso.
- Automação determinística primeiro, IA opcional; evitar cobrança surpresa, campanhas sem autorização ou diagnósticos clínicos.
- Trabalho em lotes abrangentes e coerentes; testes por impacto e regressão crítica. Não marcar teste como executado se não foi executado.
- Ao final de cada lote, atualizar PROJECT_STATE.md, ROADMAP.md, índice, decisões e riscos pertinentes; registrar commit/PR e pendências. Revisar conflitos de documentação. Não publicar produção sem critérios de aceite.
- Decisão comercial D011: central de conversas/CRM WhatsApp, filas, setores e funil exclusivos da oferta empresarial Business, com suporte individualizado; cadastro e histórico de clientes, agenda, automações e handoff no WhatsApp Business/Web permanecem na oferta comum. Entitlements no backend, não apenas na UI. Preços e SLA são hipóteses; não prometer suporte ilimitado.
- FinOps e continuidade: medir custo por tenant, isolar campanhas da agenda, reservar capacidade crítica, quotas atômicas, não cobrar retries internos nem bloquear segurança/agenda por cota de campanha; sem confirmação offline, backup independente e restauração testada. Ver docs/11-finops.md e docs/12-continuidade.md. Metas e preços ainda hipóteses, não prometer disponibilidade integral.
- D012: assinatura acessível como porta de entrada, upsells de valor e pacotes de capacidade opcionais; preservar núcleo, D011 e segurança. Nenhuma cobrança surpresa, nenhum consumo extra sem limite, nenhum saldo negativo; medir margem por tenant, testar billing e quotas antes de venda. Preços e metas hipotéticos. Ver docs/13-upsells-monetizacao.md.
