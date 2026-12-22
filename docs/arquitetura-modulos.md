# Arquitetura do repositório e dos módulos
22/12/2026. **P025, aprovada pelo fundador em 22/12/2026.** O que já existe está em [PROJECT_STATE.md](../PROJECT_STATE.md). A central de exames é o primeiro módulo (D024) e o código passa a ser construído neste repositório (D026).

## Ideia central
Um produto só, com um banco e uma publicação, dividido em um **núcleo comum** e **módulos**. O núcleo guarda o que todo módulo precisa: empresa, equipe, clientes, arquivos e avisos. Cada módulo cuida só da sua parte. Assim, quando a agenda chegar, ela usa os mesmos clientes e funcionários da central de exames, sem recadastrar nem migrar.

Não são microsserviços nem um repositório por módulo: isso multiplicaria publicação, login e custo sem ganho nesta fase.

```mermaid
flowchart TD
  E[Exames - primeiro] --> N
  A[Agenda] --> N
  C[Atendimento WhatsApp] --> N
  S[Estoque e vendas] --> N
  N[Núcleo: empresas, equipe e permissões, clientes e pets, arquivos, avisos, auditoria]
```

## O que é do núcleo e o que é do módulo
| Núcleo (compartilhado) | Observação |
|---|---|
| Empresas e módulos ativos | cada empresa liga só o que usa; verificação no servidor |
| Equipe, papéis e permissões | permissão com prefixo do módulo, como `exams.publish` |
| Clientes e contatos | celular normalizado; o mesmo celular pode servir a mais de um cliente (D020) |
| Beneficiários | pet, familiar ou outro; um cliente pode ter vários |
| Links de acesso | acesso do cliente sem senha (D025) |
| Arquivos | envio, verificação, armazenamento privado e leitura autorizada |
| Avisos | fila de saída; hoje mensagem pronta para enviar, depois WhatsApp oficial |
| Auditoria e idempotência | quem fez o quê; repetição segura de operações |

| Módulo | Dono de | Situação |
|---|---|---|
| Exames | tipos, prazos, calendário, exames, laudos, imagens | primeiro |
| Agenda | serviços, recursos, horários, reservas | futuro, especificação em [mvp/](mvp/README.md) |
| Atendimento | conversas, filas, setores | futuro, [07](07-crm-coexistence.md) e [24](24-wati-atendimento.md) |
| Estoque e vendas | produtos, movimentos, pedidos | futuro, [18](18-comercio-produtos.md) |

Módulos futuros **não ganham pasta, tabela nem código agora**. A tabela só registra as fronteiras.

## Pastas
```
apps/
  web/src/
    shell/            entrada, menu, sessão, troca de módulo
    modules/exams/    telas da equipe
    portal/           páginas abertas pelo link do cliente
  api/src/
    core/             sessão, permissões, clientes, arquivos, links, avisos
    modules/exams/    regras e rotas de exames
packages/
  contracts/          tipos e validações usados por web e api
supabase/
  migrations/         sequência única, versionada
  tests/              isolamento entre empresas e permissões
tests/e2e/            jornadas críticas no navegador
docs/
```
`packages/` começa só com `contracts`. Outro pacote só é criado quando duas partes realmente usarem o mesmo código. Isto simplifica o layout de [mvp/arquitetura.md](mvp/arquitetura.md), que previa seis pacotes para a agenda.

## Regras que mantêm os módulos separados
1. Módulo pode usar o núcleo. O núcleo não conhece nenhum módulo.
2. Um módulo não importa código nem lê tabelas de outro. Se precisar de algo, pede pela interface do outro módulo ou reage a um evento gravado na mesma transação.
3. Se dois módulos precisam do mesmo dado, ele provavelmente é do núcleo.
4. Uma verificação automática de imports na CI reprova a violação das regras 1 e 2.
5. Nada de regra específica de veterinária no núcleo: lá existe "beneficiário"; "pet" e "tutor" são os nomes mostrados na tela.

## Banco
- Um projeto Supabase próprio do Fluy, separado dos outros produtos do fundador.
- Schemas privados: `core` para o núcleo e um por módulo, começando por `exams`. O navegador não acessa nenhum deles direto; passa sempre pela API.
- Toda tabela operacional tem `organization_id`, com chaves estrangeiras compostas que impedem ligar dados de empresas diferentes, e RLS como segunda barreira. É o padrão que o `central-exames` já usava com `clinic_id`.
- Módulo pode ter chave estrangeira para `core`, nunca para outro módulo.
- A empresa vem da sessão validada no servidor. No código de origem ela é fixa por instalação, o que obrigaria a publicar uma cópia por clínica.

## Tecnologia
React, TypeScript e Vite na interface; Cloudflare Worker na API; Supabase para banco, login e arquivos. É a proposta P021, já comum aos dois repositórios. Conferir versões e limites na documentação oficial ao iniciar cada etapa.

## Como entra um módulo novo
1. Decisão do fundador registrada em [mvp/decisoes.md](mvp/decisoes.md).
2. Pasta `docs/<modulo>/` com escopo e critérios de aceite.
3. Schema, permissões com prefixo e ativação por empresa.
4. Pastas em `apps/web` e `apps/api`, com testes de isolamento.
