# Fluy

**Deixe seu negócio fluir.**

Plataforma brasileira de gestão e crescimento para microempreendedores, autônomos e pequenas empresas de serviços e comércio, extensível a operações maiores. Pedidos e vendas via WhatsApp são a segunda porta de entrada proposta, após validação do núcleo de agendamento. Agendamento automático pelo WhatsApp é a porta de entrada; organização, finanças, automações e crescimento sustentam o valor recorrente. Piloto inicial em estética, expansão posterior para veterinária e outros serviços. [Visão e posicionamento](docs/17-visao-posicionamento.md) · [Expansão comércio](docs/18-comercio-produtos.md).

## Prioridade atual: central de exames (22/12/2026)
O primeiro produto do Fluy ajuda clínicas a não perder prazos de exames e permite ao tutor acompanhar o andamento e ver laudo e imagens por um link no WhatsApp. [Escopo](docs/exames/README.md) · [Arquitetura dos módulos](docs/arquitetura-modulos.md) · [Plano de migração](docs/exames/migracao.md). A agenda, tratada abaixo como prioridade, passa a ser um módulo seguinte.

## Executar
Node.js 22.18 ou superior.
```sh
npm ci
npm run dev     # interface local
npm run check   # fronteiras, tipos, testes e build
```
Hoje há a base do repositório e o [banco](supabase/README.md), testado só localmente: com login da equipe, registro de exames e painel de prazos. Ainda sem envio de laudos, portal do tutor ou publicação.

Para ver funcionando neste computador, com dados fictícios e um Postgres local descartável:
```sh
npm run build
FLUY_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run demo
```
A variável `BRAND="#00a99d"` troca a cor da clínica na demonstração. Usar somente dados fictícios.

## Comece aqui
- [AGENTS.md](AGENTS.md): regras permanentes para colaboradores e IAs.
- [PROJECT_STATE.md](PROJECT_STATE.md): estado vivo, evidências, bloqueios e próximo lote.
- [ROADMAP.md](ROADMAP.md): curadorias e etapas de implementação.
- [Índice das curadorias](docs/INDEX.md): mercado, produto, UX, arquitetura, Meta, negócio, piloto e governança.

## Princípios
WhatsApp oficial com Coexistence para número atual; agenda transacional sem sobreposição exclusiva; lista de espera e recuperação de faturamento; personalização progressiva; experiência mobile-first; arquitetura multi-tenant; dados mínimos; preços transparentes.

## Ofertas (decisão comercial)
Agenda e automação acessíveis com cadastro de clientes e handoff pelo WhatsApp Business/Web; CRM de conversas multiusuário e multissetorial exclusivo da oferta Business, com suporte individualizado. Mesma plataforma; preços e limites ainda em validação.

## Estado
Pré-desenvolvimento. Documentação inicial publicada em 28/11/2026. Base do código criada em 22/12/2026, sem conexão Meta, banco ou deploy. Não ativar número principal da clínica antes dos gates documentados e da autorização da proprietária.

## Visão D016
Produtos e serviços combináveis na mesma organização, sem segmentação excludente. Agendamento WhatsApp atrai; gestão, métricas explicáveis, metas, orientação prática e automação sustentam crescimento. Emissão fiscal automatizada do assinante pós-lançamento. [Gestão e evolução](docs/19-gestao-evolucao.md).

## Agenda 0.1 — prioridade até 22/12/2026, hoje módulo futuro
[Especificação do piloto](docs/mvp/README.md) · [Requisitos](docs/mvp/requisitos.md) · [Arquitetura](docs/mvp/arquitetura.md) · [Meta e operação](docs/mvp/meta-operacao.md) · [Plano de execução](docs/mvp/execucao.md) · [Decisões](docs/mvp/decisoes.md).
O primeiro piloto é agenda + WhatsApp Flows, sem IA e sem inbox própria. Visão comercial anterior mantida para fases futuras. Repositório temporariamente público; somente dados sintéticos, sem credenciais ou dados privados. Estado atual em PROJECT_STATE.md. Nenhuma implementação comprovada nesta fase documental.

## Visão consolidada e D023 (03/12/2026)
[Visão completa do Fluy](docs/VISAO-FLUY.md) · [Aprovação profissional](docs/mvp/aprovacao-profissional.md). O primeiro MVP cria solicitações por Flow e confirma a agenda apenas após aceite do profissional; recusa devolve ao cliente opções atualizadas. Demais módulos permanecem evolução futura.
