# Estado vivo do Fluy — seção vigente
**Atualização 2026-12-22 | Central de exames | etapas 1 a 7 na main, ambiente de teste publicado**

## Retomada rápida
Ler AGENTS.md, [escopo da central de exames](docs/exames/README.md), [arquitetura dos módulos](docs/arquitetura-modulos.md), [plano de migração](docs/exames/migracao.md) e [decisões](docs/mvp/decisoes.md). Conferir branch e pull requests abertos.

## O que mudou em 22/12
- D024: a central de exames passa a ser o primeiro produto; a agenda para estética fica para depois.
- D025: o tutor entra por link enviado no WhatsApp; a equipe informa só o celular.
- D026: a construção acontece neste repositório; o `central-exames` vira fonte do que aproveitar.
- P025: organização em núcleo e módulos aprovada pelo fundador.
- P029, P031 e P032 já têm resposta do fundador; P026, P027, P028 e P030 seguem como propostas técnicas.
- Nenhum plano pago por enquanto, por decisão do fundador.

## Próximo passo
Conferir o percurso completo no [ambiente de teste](docs/publicacao-teste.md), só com dados fictícios. O banco de teste tem as migrações até `20261222233000`; a partir daí, só migração nova.

## Etapa 1 — base do repositório
Pastas da arquitetura proposta, interface e API mínimas (só página inicial e `/api/health`), regras puras de celular, prazo e urgência em `packages/contracts`, verificação de fronteiras entre módulos e CI. Prazos e celular foram reescritos a partir do `central-exames` (`e8b03c9`) e da demonstração de 22/12; nenhum arquivo foi copiado. Não há login, banco, envio de arquivos nem publicação.

## Etapa 2 — banco
Esquemas `core` e `exams` em `supabase/migrations`, reescritos a partir do `central-exames` (`e8b03c9`). [Como funciona](supabase/README.md). Diferenças em relação ao plano e à origem:
- `core.notifications` ficou para a etapa 6, porque o aviso diário (P031) não foi decidido.
- Solicitante e executor do exame saíram, para o registro pedir só celular, pet, tipo e responsável.
- O link abre direto, sem confirmação, por decisão do fundador em 22/12/2026.
- Imagens pertencem a uma versão do laudo e entram e saem do ar junto com ela.
Validade do link é informada pela API a cada emissão; o valor padrão ainda é decisão do fundador e da clínica.

## Etapa 3 — equipe
- Login pelo Supabase Auth com sessão em cookie que a página não lê, registro de exame, painel de prazos e mudança de etapa.
- Unidades dentro da mesma clínica, a pedido do fundador em 22/12/2026. Elas dividem tutores e pets, com opção de não dividir, como ele confirmou no mesmo dia. [Como funciona](supabase/README.md).
- Cor por clínica, guardada no banco.
- As migrações da etapa 2 foram editadas para incluir unidades, porque nenhum banco foi criado com elas. Depois do primeiro banco real, só migração nova.
- Ajustes pedidos pelo fundador em 22/12/2026: registro com WhatsApp, pet, nome do tutor opcional, data do exame e quem o fez; prazo contado da data do exame; lista agrupada por prazo (o quadro por colunas saiu com o visual novo).
Ainda faltam: tela para administrar equipe, unidades, compartilhamento de cadastro, cor, tipos de exame e feriados; segundo fator no login; recuperação de senha.

## Etapa 4 — laudo e imagens
- Envio de um PDF de até 20 MB e até 30 imagens (JPG, PNG ou WebP) de até 15 MB cada, com conferência do pet antes de publicar.
- O servidor reconhece o tipo pelo conteúdo, recusa PDF com conteúdo ativo visível e guarda o hash. 
- Sem antivírus, por decisão do fundador em 22/12/2026 (P029). Risco aceito: um PDF com vírus enviado pela equipe pode chegar ao tutor. A verificação pode ser ligada depois em `services.scan`.
- Arquivos em balde privado, por uma interface trocável; a implementação pronta usa o Supabase Storage (balde `exams`, chave `SUPABASE_SECRET_KEY` só na API) e nunca foi testada contra um projeto real.
- Substituir ou retirar exige motivo, que fica na auditoria. O histórico de versões é preservado.
Falta: limpar arquivos de envios interrompidos, que ficam guardados sem aparecer para ninguém.

## Etapa 5 — página do tutor
- "Avisar tutor" gera um link e a mensagem pronta; a equipe confere o número e envia pelo próprio WhatsApp. A mensagem não cita pet nem exame.
- O link abre direto em andamento, laudo e imagens, sem login nem confirmação: decisão do fundador em 22/12/2026. Quem tiver o link vê os exames.
- Número errado: a equipe corrige em "Avisar tutor", e os links enviados antes param de funcionar.
- O código fica depois do `#` do endereço, então não chega ao servidor no pedido da página nem aos registros dele.
- Validade do link: 90 dias (`linkDays`), proposta a confirmar com o fundador e a clínica.
A equipe vê quando o tutor abriu a página depois da publicação.

## Visual e etapas do exame
- Visual "Limpo", escolhido pelo fundador em 22/12/2026 entre três opções: fundo branco, linhas finas e a cor da empresa só em botões e destaques. Ícones Lucide (`lucide-react`), sempre junto do texto.
- Etapas: a fazer, em andamento e pronto. O passo de revisão saiu do banco, da API e das telas. O tutor vê só "em andamento", com a data prevista, e "pronto".

## Etapa 6 — administração da clínica
- Em Configurações, para quem tem `core.manage`: equipe (convite, função, permissões e unidades), unidades, tipos de exame e prazos, profissionais, laboratórios, feriados, nome, cor e compartilhamento de cadastros entre unidades.
- Substituído na etapa 10: convite e nova senha por link que a administração copiava e enviava, porque não há domínio para e-mail na fase de testes. "Esqueci a senha" continua por e-mail e depende de configurar os modelos no Supabase.
- Ninguém tira o próprio acesso de administração, e a clínica sempre tem uma unidade ativa.

## Quem vê cada exame
- Regra do fundador em 22/12/2026: o médico vê só os próprios exames; recepção e administração veem todos. Vale no banco, para painel, laudos, imagens e links.
- O aviso de exame repetido no mesmo dia continua aparecendo quando o outro registro é de um colega, sem mostrar de quem é.

## Etapa 8 — entrada do tutor pelo site
- Decisão do fundador em 22/12/2026: sem envio automático pelo WhatsApp por enquanto. A clínica manda o link pelo próprio WhatsApp, e o tutor também entra pelo site com o WhatsApp e um código fixo de 6 números.
- O código é criado no primeiro aviso, vale para todos os pets do tutor naquela clínica e vai em toda mensagem. Só muda quando a equipe troca ou corrige o número; os dois casos cancelam links e sessões.
- Cinco erros em 15 minutos, ou 20 em um dia, travam a entrada por código daquele celular; o link continua funcionando.
- Quem vê só os próprios exames envia apenas o link, porque o código abre todos os exames do tutor.
- Testes locais em 22/12/2026: `npm run check` (20 de 20), `npm run test:db` (38 de 38) e o percurso no Chrome em 1280, 390 e 320 pixels.

## Etapa 9 — melhorias de uso
- O fundador escolheu em 23/12/2026 construir as 14 melhorias da avaliação pelas heurísticas de Nielsen. As 6 graves vêm primeiro, e as 8 menores, depois delas.
- As janelas usam `apps/web/src/Dialog.tsx`: perguntam antes de descartar o que foi preenchido, e o botão voltar do celular fecha só a janela.
- Acesso vencido com a tela aberta pede para entrar de novo por cima dela. O que estava preenchido fica só na memória da página e some se outra pessoa entrar.
- “Já foi feito” pode ser desfeito (`exams.undo_perform`) enquanto for a última mudança do exame e não houver laudo enviado.
- A busca (`/api/exams/search`) alcança todas as situações e respeita as mesmas políticas de acesso da lista.
- O registro mostra os 6 tipos mais usados e busca os outros quando há mais de 8. A última unidade usada fica guardada no aparelho.
- Quem vê todos os exames filtra por médico. Atrasados e os de hoje aparecem inteiros; os outros grupos começam com 5 exames.
- Testes locais em 23/12/2026: `npm run check` (20 de 20), `npm run test:db` (40 de 40) e o percurso no Chrome em 1280, 390 e 320 pixels.
- Erros de formulário aparecem ao lado do campo (`apps/web/src/fields.tsx`), e o telefone ganha pontuação ao digitar (`PhoneInput.tsx`).
- Para a equipe, um resultado é “enviado” e um exame tem “prazo”. O tutor continua vendo “previsão”.
- Quem erra o código demais vê quanto tempo falta (`core.enter_with_code` devolve os minutos). O aparelho do tutor guarda só o nome e o WhatsApp da clínica, até ele tocar em “Sair”.
- Clínica nova mostra os primeiros passos a quem administra. A aba “Clínica” pergunta antes de sair com mudanças não salvas.
- Testes locais das 8 menores em 23/12/2026: `npm run check` (21 de 21), `npm run test:db` (40 de 40) e o percurso no Chrome em 390 pixels. Faltam aplicar no banco de teste, com ok do fundador e antes de publicar: `20261223120000_undo_perform` e `20261223140000_code_wait`.

## Etapa 10 — contas da equipe
- Pedido do fundador em 24/12/2026: a administração cria usuário e senha para médicos e recepcionistas, com permissões, e pode trocar a senha, editar e apagar. Substitui o convite por link.
- A pessoa entra com um usuário, como `camila.souza`, ou com o e-mail. O usuário é único em todo o Fluy e vira um endereço interno `.invalid`, que não recebe mensagens (`packages/contracts/src/login.ts`).
- A senha criada pela administração é provisória: a API recusa tudo até a pessoa criar a própria. A marca fica nos metadados da conta no Supabase Auth.
- Em “Conta”, cada pessoa troca a própria senha informando a atual. Toda troca encerra as sessões abertas.
- Desativar é reversível. Apagar tira da equipe, encerra a conta se ela não serve a outra clínica e libera o usuário; exames e auditoria continuam com o nome de quem fez. Nos dois casos, os exames em aberto podem passar para outro profissional.
- Uma clínica não troca senha nem usuário de quem também trabalha em outra. Ninguém apaga a si mesmo nem perde o próprio acesso de administração.
- Limite conhecido: quem entra só com usuário não recebe o aviso diário nem recupera a senha por e-mail; pede uma nova à administração.
- Testes locais em 24/12/2026: `npm run check` (25 de 25), `npm run test:db` (42 de 42) e o percurso no Chrome em 1280 e 390 pixels. As contas foram testadas com login de mentira, não com o Supabase real. Falta aplicar no banco de teste, com ok do fundador e antes de publicar: `20261224130000_team_accounts`.

## Etapa 11 — acesso do tutor
- Pedido do fundador em 24/12/2026: cobrir as nuances do acesso do tutor, tendo os concorrentes como guia. Referências lidas em 24/12/2026, só nas páginas públicas: [VetSoft](https://www.vetsoft.com.br/area-tutor), [SimplesVet](https://suporte.simples.vet/pt-BR/articles/741798-quais-informacoes-meus-clientes-poderao-visualizar-no-portal-simplespet), [Vello](https://software.idexx.com/vello), [Instinct](https://instinct.vet/blog/instinct-portal-introduction/) e [Diagno Prime](https://diagnoprime.com.br/exames-online). Nenhum produto foi testado.
- O laudo abre direto do servidor, com nome de arquivo, e as imagens só são baixadas quando chegam perto da tela. Antes, tudo era baixado inteiro ao abrir a página.
- “Enviar resultado a outra pessoa” usa o compartilhamento do aparelho e manda só o arquivo, sem dar acesso aos outros exames. Só aparece onde o navegador permite.
- Imagens em tela cheia, com ampliar, baixar e enviar.
- “Tutor abriu” passa a valer por resultado (`exams.result_openings`): conta quando o laudo ou uma imagem daquele exame é carregada, não quando a página abre.
- Resultados ainda não abertos ficam em destaque, os outros exames ficam separados por pet, e o tutor é avisado de resultado corrigido ou retirado e de previsão alterada. O motivo escrito pela equipe não aparece para ele.
- Na entrada, dá para colar a mensagem inteira da clínica. O botão da clínica abre o WhatsApp já com o assunto.
- Correção do fundador em 24/12/2026: a clínica não avisa pelo WhatsApp quando o resultado sai. A página não promete mais esse aviso, e os botões dizem “resultado”, porque o PDF pode ser o próprio exame.
- A página já aceita `message`, `has_report` e `report_pending`, que vêm da etapa do fluxo do médico.
- Testes locais em 24/12/2026: `npm run check`, `npm run test:db` (40 de 40) e o percurso no Chrome em 390 pixels, com o compartilhamento simulado. Não testados: iPhone, Android e Safari reais. Aplicar `20261224170000_tutor_access` no banco antes de publicar a API.

## Etapa 12 — fluxo do médico
Pedido do fundador em 24/12/2026: pensar em todas as nuances do trabalho do médico.
- Depois de registrar um exame feito, ou de tocar em “Já foi feito”, o aviso oferece “Enviar resultado”.
- O resultado pode ter só imagens. A pessoa diz se o laudo vem depois ou se o exame não tem laudo. Com laudo pendente (`exams.report_pending`), o exame segue na lista e no aviso diário, com o mesmo prazo.
- Quem não trabalha com imagens não vê o campo: ele aparece sozinho só nos tipos de exame que já tiveram imagens; nos outros, em “Adicionar imagens” (pedido do fundador em 24/12/2026).
- O mesmo envio pode valer para outros exames do pet que esperam resultado. Cada exame guarda a sua cópia dos arquivos; se a internet cair no meio, a nova tentativa continua do exame que faltou.
- “Editar resultado” parte dos arquivos que estão no ar: cada um mostra se fica, sai ou será trocado, e um resumo diz o que o tutor vai ver antes de salvar (`ResultFiles.tsx`, pedido do fundador em 24/12/2026).
- “Retirar” fica separado de “Editar”, mais discreto e com o efeito escrito: “O tutor deixa de ver”. O olho riscado significa sempre deixar de ver; a seta curva, desfazer; o arquivo com seta, trocar arquivo.
- Mudar o prazo é um toque: “Amanhã”, “Em 2 dias” e “Em 1 semana”, cada um com a data, ou “Outra data”. Nada vem marcado. Em tipos que contam dias úteis, as datas pulam fim de semana e feriado, e o nome do botão muda (“Próximo dia útil”). Regra em `deadlines.ts`; escolha do fundador em 24/12/2026.
- Recado ao tutor (até 500 letras), mostrado junto do resultado.
- Anotação da equipe (`exams.note`), que o tutor não vê. Pode acompanhar mudança de prazo ou de responsável e sai da lista quando o resultado fica completo.
- Exame passado por um colega mostra quem passou. O histórico do exame aparece em “Alterar” e em “Ver resultado”.
- Testes locais em 24/12/2026: `npm run check`, `npm run test:db` (suíte completa, já com as contas da equipe e o acesso do tutor) e o percurso no Chrome em 1280, 390 e 320 pixels. Não testado em celular real nem no Safari. Falta aplicar no banco de teste, antes de publicar: `20261224150000_doctor_flow`.

## Etapa 13 — tutor entra com WhatsApp e CPF
- D027, do fundador em 24/12/2026: a equipe não envia mais mensagens aos tutores. O tutor entra em `/ver` com o WhatsApp e o CPF. O link e o código de 6 números continuam aceitos, como reserva.
- Registro: WhatsApp, CPF e nome do pet, mais o tipo de exame em um toque. Data (hoje), quem fez e unidade vêm preenchidos e ficam em “Mudar”; quem não tem profissional ligado ainda escolhe o responsável. O nome do tutor saiu do registro.
- O cadastro existente é achado pelo WhatsApp e, se o número for novo, pelo CPF. Só entram pets e exames novos. Quem tem `core.customers` pode trocar o número ali mesmo.
- O CPF (`core.customer_documents`) é conferido pelos dígitos verificadores e nunca volta para a tela. Registrar de novo não troca o CPF; corrigir troca e encerra os acessos abertos. O limite de tentativas é o mesmo do código.
- Mesmo WhatsApp e CPF em mais de um cadastro: o tutor escolhe onde entrar.
- Em Configurações, Clínica: cartão com endereço e QR code para o balcão. O endereço é o do site em uso; imprimir de novo quando o domínio mudar.
- Testes locais em 24/12/2026: `npm run check`, `npm run test:db` (46 de 46) e o percurso no Chrome em 390 pixels. Aplicar `20261224190000_customer_document` antes de publicar.

## Etapa 14 — fluxo da recepção
- Pedido do fundador em 24/12/2026. A visão “Pendências” (antes “Recepção”) traz os retornos combinados com tutores e os resultados atrasados, juntos por quem os deve, com mensagem pronta para cobrar.
- Decisão do fundador em 24/12/2026: a equipe não avisa mais o tutor pelo WhatsApp. Saíram o grupo “Falta avisar o tutor” e os botões “Avisar tutor” da lista. O link também saiu da ficha (etapa 16).
- Aparece para quem tem `exams.view_all` e `core.links`. Quem não faz exames nem administra começa por ela.
- O nome do tutor abre a ficha dele, com os exames de todos os pets, os contatos anotados e a correção do nome, do número e do CPF. A ficha diz só se há CPF, nunca qual é.
- `exams.contacts` guarda conversas, tentativas e cobranças (`chased`), com quem fez e quando. Cada linha pertence a um exame e segue o acesso dele. `exams.mark_notified` passou a gravar ali também.
- A cobrança sai pelo WhatsApp de quem está na recepção, que confirma depois de enviar.
- Referência: o ezyVet mostra retornos ao cliente em uma lista de pendências ([guia da Cornell](https://bpb-us-e1.wpmucdn.com/blogs.cornell.edu/dist/4/8441/files/2018/09/Communications-Terms-and-Scenario-Guide-v1-zxh0vl.pdf), consultado em 24/12/2026; guia de 2018).
- Testes locais em 24/12/2026: já com as etapas 10 a 13, `npm run check`, `npm run test:db` e o percurso no Chrome em 1280, 390 e 320 pixels. Falta aplicar no banco de teste, antes de publicar: `20261224160000_reception` e `20261224180000_no_tutor_notice`.

## Etapa 15 — senha do tutor, LGPD e testes dos fluxos
- D028: no primeiro acesso o tutor usa WhatsApp e CPF e cria uma senha de 6 números; depois, só ela vale. A tela tem um campo, “CPF ou senha”, que também aceita o código fixo. Quem esqueceu pede à recepção, que libera em “Esqueceu a senha”, na ficha.
- Senhas óbvias ou com números do WhatsApp e do CPF são recusadas. Acertar o CPF não zera a conta de erros. Corrigir o CPF apaga a senha; corrigir o número, não. A mesma pessoa em outra clínica, com WhatsApp e CPF iguais, usa a mesma senha.
- [LGPD](docs/exames/lgpd.md): cópia e exclusão dos dados do tutor na ficha, aviso antes de informar o CPF, texto padrão quando a clínica não salvou o dela, limpeza diária de acessos antigos, registro das operações e roteiro para vazamentos.
- Entrada da equipe com limite também por conta, além do limite por conexão.
- `npm run test:e2e`: cinco fluxos no navegador, também na verificação dos pull requests.
- A exclusão apaga os arquivos antes de confirmar a transação. Se o armazenamento falhar, nada muda e dá para repetir.
- Testes locais em 24/12/2026: `npm run check`, `npm run test:db` (52 de 52) e `npm run test:e2e` (5 de 5). Não testados: exclusão no Supabase Storage real, celular real e Safari. Aplicar `20261224200000_customer_password` e `20261224210000_privacy` e publicar em seguida: entre um passo e outro, a entrada do tutor não funciona.

## Etapa 16 — revisão das telas da equipe
- O fundador escolheu em 24/12/2026 as 14 melhorias da [revisão das telas](https://claude.ai/artifact/Gx6QjviKTyWGMWt3YyypEv). Esta etapa traz as da lista, das pendências, da ficha do tutor e do cadastro da equipe (nº 2, 3, 5, 6, 8, 10, 11 e parte do 14).
- “Anotar contato” começa sem nada marcado. O resultado atrasado pode ser enviado direto das pendências, por quem tem `exams.publish`.
- A ficha não envia mais o link; as rotas `/api/exams/link` e `/api/exams/notified` ficaram sem tela. Links e códigos já entregues continuam funcionando.
- “Corrigir dados” reúne nome, WhatsApp e CPF. O nome do médico só aparece na lista quando há mais de um.
- Cada ícone tem um significado só na área da equipe.
- Testes locais em 24/12/2026: `npm run check`, `npm run test:db` (52 de 52), `npm run test:e2e` (6 de 6) e o percurso no Chrome em 1280, 390 e 320 pixels. Sem migração. Não testado em celular real nem no Safari.

## Etapa 17 — cópia de segurança e alerta
- [Cópia de segurança](docs/exames/copia-de-seguranca.md) diária do banco e, a cada hora, dos arquivos novos, no R2 da Cloudflare, sem serviço pago. Vence em 30 dias.
- Alerta pelo GitHub quando o site, o banco ou a cópia falha, porque ainda não há domínio para e-mail. A data da última cópia aparece em Configurações, Clínica.
- `scripts/restore.ts` recupera uma cópia em um projeto novo. Um teste copia, recupera e compara tabela por tabela.
- Antes de publicar: criar o balde privado `fluy-backups` e aplicar `20261225000000_backup`. Sem o balde, a publicação falha.
- No ar no ambiente de teste desde 24/12/2026, com a primeira cópia completa. Não testada: a recuperação em um projeto Supabase real.

## Etapa 18 — menos passos para a equipe
- O fundador escolheu em 24/12/2026 as 9 simplificações da [avaliação de cada usuário](https://claude.ai/artifact/UVbXBtn6N211tqnXn9FTS1). Esta etapa traz as nº 3, 4, 5 e 8.
- “Primeiros passos” pede equipe, WhatsApp da unidade, cartaz com QR code e primeiro exame. O cartaz conta como feito no aparelho em que alguém tocou em “Imprimir”.
- WhatsApp opcional da equipe em `core.member_phones`, que só as funções do banco leem. O número vai para quem administra e, só de quem está na lista, para quem cobra. “Cobrar” e “Acesso criado” abrem a conversa da pessoa. “Já cobrei” continua, porque abrir o WhatsApp não garante o envio.
- “Nova pessoa” pede nome, função, unidade e WhatsApp. Usuário e senha provisória ficam em “Mudar”, que se abre sozinho se o usuário já existir.
- No celular, unidade e médico ficam em “Filtrar”, e o botão diz quais filtros estão valendo.
- Aplicar `20261225100000_staff_phone` antes de publicar: sem ela, Configurações e Pendências não abrem.

## Aguardam o fundador
Validade do link do tutor. Antes do primeiro exame real, tornar os repositórios privados (P032).

## Evidências
Documentos: leitura dos dois repositórios em 22/12/2026.
Etapa 1: `npm run check` executado localmente em 22/12/2026 com Node 22.24: fronteiras sem problemas, tipos corretos, 10 de 10 testes aprovados, build da interface e simulação de publicação da API (`wrangler deploy --dry-run`) concluídos; `npm audit` sem vulnerabilidades. Não executados: testes de navegador e publicação.
Etapa 2: `npm run test:db` executado localmente em 22/12/2026 com Postgres 16: 14 de 14 testes aprovados, com isolamento entre empresas, permissões, registros simultâneos, publicação e link. Com o filtro de empresa removido de propósito, o teste de isolamento falhou, como esperado. Não executado em um projeto Supabase.
Etapa 3: em 22/12/2026, localmente, `npm run test:db` com 21 de 21 testes aprovados e `npm run check` com todos os testes aprovados. No Chrome, em 1280 e 390 pixels, com login de mentira: entrada, senha errada, registro, aviso de exame repetido, mudança de etapa, filtros e saída. O login real do Supabase e a publicação na Cloudflare não foram testados.
Etapa 4: em 22/12/2026, localmente, `npm run test:db` com 23 de 23 testes aprovados e `npm run check` aprovado. No Chrome, em 1280 e 390 pixels, com dados fictícios: arquivo recusado, publicação com imagens, abertura do laudo, substituição e retirada. Não testados: Supabase Storage real e limites de memória do Worker.
Etapa 5: em 22/12/2026, localmente, `npm run test:db` com 24 de 24 testes aprovados e `npm run check` aprovado. No Chrome, com dados fictícios, de ponta a ponta entre equipe e tutor em 390 pixels: link inválido, entrada direta, andamento, correção do número, resultado, download e volta. Não testados: celular real, Safari e envio de verdade pelo WhatsApp.

---

## Agenda 0.1 — estado em 03/12/2026 (adiada por D024)
**Atualização 2026-12-03 | MVP 0.1 | L00 em andamento (documentação)**

### Retomada da agenda
Leia AGENTS.md, README.md, ROADMAP.md, docs/INDEX.md e docs/mvp/README.md; confirme branch/HEAD e PRs abertos. Texto preservado de 03/12; a prioridade atual está na seção vigente, acima. Em caso de divergência de prioridades prevalecem D021/D022/D023 e docs/mvp; não apagar decisões anteriores. Não depender de chats.

### O que ocorreu
- 28/11: curadorias D001–D020, visão ampla; sem código comprovado.
- 02/12: fundador aprovou piloto reduzido de agenda integrada + WhatsApp Flows sem IA, preservando CRM Business futuro. Documentação técnica consolidada em docs/mvp (6 arquivos); repositório Marcel-Assis/fluy confirmado público, main com documentação anterior. Base anterior à consolidação: 484e9e49249121ae072ad98e41496d972c4d7890. Atualização exclusivamente documental; evidência é o diff Git desta alteração. Não houve configuração Meta, deploy, migração, código de aplicação, teste de engenharia ou habilitação comercial.

- 03/12: benchmark documental Wati de atendimento, roteamento, regras, chatbots, Flows e Coexistence publicado em docs/24-wati-atendimento.md; modelagem e esforço Business são propostas, sem aprovação de ampliação do piloto. Fontes públicas datadas; nenhum teste de produto, código, integração ou CI executado. D021/D022 e próxima ação L00 mantidos.

- 03/12: D023 aprovado pelo fundador: solicitações Flow aguardam aceite profissional; recusa libera horário e oferece nova escolha. Visão integral consolidada em docs/VISAO-FLUY.md; especificação D023 em docs/mvp/aprovacao-profissional.md; requisitos, arquitetura, operação, estimativas, roadmap, AGENTS e governança atualizados. Somente documentação, sem implementação/testes. Prazo 30 min e canal alternativo são propostas.

### O que ocorre (L00)
| ID | Tarefa | Estado | Evidência / dependência |
|---|---|---|---|
| L00.1 | Localizar repositório existente | Concluído | Marcel-Assis/fluy, main, público; metadados GitHub 02/12 |
| L00.2 | Consolidar baseline e regras para IAs | Concluído documentalmente | docs/mvp e atualização dos arquivos-raiz nesta alteração |
| L00.3 | Verificar quotas/acesso de Supabase e Cloudflare | Pendente | não provisionar recurso pago; projeto independente |
| L00.4 | Definir sandbox Meta | Pendente | fundador: conta/app/portfólio, número teste e destinatários |
| L00.5 | Provar mensagem e Flow dinâmico criptografado | Pendente | endpoint de teste e integração oficial, dados sintéticos |
| L00.6 | Provar reserva transacional de teste | Pendente | sandbox/Postgres; sem número principal |
| L00.7 | Validar rota comercial e diagnóstico | Pendente externo | elegibilidade, documentação empresarial, parceiro e regras reais |
| L00.8 | Provar aprovação profissional e alternativa | Pendente | número autorizado de teste, template/botões, callback correlacionado, recusa/expiração, Flow reaberto |

### O que vai ocorrer
Próxima ação: checar recursos existentes e caminhos de sandbox sem criar cobrança; orientar fundador nas etapas manuais da Meta, preparar prova de conceito mínima, registrar evidências e reestimar esforço. L01 fundação -> L02 agenda -> L03 WhatsApp -> L04 automações -> L05 qualidade -> L06 implantação. Frentes independentes podem avançar por contratos; produção depende dos gates em docs/mvp/execucao.md. Estimativa revisada D023: 88–135h engenharia, 7–14h manual, 3–6 semanas anteriores como referência favorável a reavaliar após spike, não compromisso.

### Bloqueios / ações humanas
Meta: rota própria sem CNPJ não comprovada, Coexistence do número principal, versão Embedded Signup e tarifas a revalidar. Infra: quotas, credenciais e autorização de eventuais custos. Clínica: catálogo, equipe, expediente, recursos, política, compromissos futuros, consentimento e treinamento; política de prazo de aprovação, contatos individuais dos profissionais, fallback de recepção e testes de recusa. Não registrar dados reais/segredos no repositório público. Nenhuma autorização para conectar número principal, disparar mensagens reais ou contratar serviços.

### Evidências de qualidade
Somente leitura de metadados/arquivos e revisão documental nesta rodada. Nenhum teste funcional, de segurança, concorrência, integração, CI ou homologação executado. Próximos lotes devem registrar comando, ambiente, referência de commit/PR, resultado e limitações. Atualizar esta seção vigente e acrescentar log curto; não duplicar status em outros documentos.

### Modelo obrigatório de atualização por lote
Data | lote | branch/PR/commit verificável | entregas | arquivos/decisões afetados | testes executados e não executados | falhas e riscos | ações humanas | próximo passo | estimativa revisada. Se estratégia mudou, registrar ID e impacto em docs/mvp/decisoes.md; atualizar requisitos/roadmap na mesma alteração. Não atribuir SHA inexistente ao próprio commit. Registrar evidências de aprovação externa apenas quando comprovadas.
 
---

## Histórico preservado (não representa estado atual)

# Estado vivo do Fluy
2026-11-28 — lote 01, fundação documental.
Nome definido: Fluy. Repositório privado Marcel-Assis/fluy. Visão: atendimento, agenda, gestão e recuperação de faturamento com WhatsApp oficial, UX simples e preço acessível. Piloto: clínica de estética; validação seguinte: veterinária onde fundador trabalha. Não há autorização para conectar números ou enviar mensagens reais.
Documentação inicial em docs/INDEX.md. Todas as curadorias estão em v0.1; cinco concorrentes com fontes próprias e evidências iniciais Sebrae/Meta/Postgres/ANPD. Nenhum software concorrente foi testado, nenhuma entrevista foi feita, nenhum teste de engenharia executado, nenhuma API Meta conectada, nenhuma aprovação obtida. Não há código nem deploy.
Próximo lote: aprofundar matriz competitiva (~20 concorrentes, separar fontes próprias/terceiros), checklist de requisitos/limitações Meta v4 e diagnóstico piloto; atualizar docs e roadmap. Bloqueadores produção: elegibilidade e aprovação Meta, diagnóstico/consentimento proprietária, agenda concorrente testada, marca e LGPD. Preços, arquitetura e metas documentados como hipóteses.
Ao retomar: ler AGENTS.md, README.md, ROADMAP.md, docs/INDEX.md; confirmar estado no Git e atualizar este arquivo em cada lote. Não depender da memória do chat.
Adendo 2026-11-28: fundador sem CNPJ; preservar WhatsApp Web é requisito. Investigação oficial e proposta de CRM multissetorial registradas em docs/07-crm-coexistence.md. Prioridades e custos a validar, nenhum teste real. Considerar versão Embedded Signup vigente, pois documentação atual menciona v5.

## Lote 02 — 2026-11-28
Matriz documental ampliada a 20 produtos em docs/08-matriz-competitiva.md (5 anteriores + 15 novos). Requisitos F01–F20 em docs/09-requisitos-produto.md. CRM básico no piloto, setores/equipe avançados no lançamento antes de veterinária. Preços comparáveis, avaliações, demos, entrevistas e testes ainda pendentes; SimplesVet preço bloqueado 403. Nova hipótese de contagem da franquia Meta em coexistência registrada, confirmar oficialmente. Próximo: jornadas UX detalhadas, diagnóstico da clínica, gate Meta/CNPJ, modelo de dados e critérios técnicos. Nenhum código, conta Meta ou deploy realizado.

## Decisão comercial D011 — 2026-11-28
Fundador definiu CRM de atendimento exclusivamente para empresas com preço maior e suporte individualizado. Substitui o trecho histórico 'CRM básico no piloto': oferta comum valida agenda/automação/contatos/handoff pelo app e Web, sem inbox. Business agrega inbox, setores, funcionários, funil e suporte assistido. R$39,90 individual, R$69,90 agenda equipe e R$249,90 Business são hipóteses, não preços confirmados; medir custo de suporte, assentos e SLA. Próxima curadoria UX separa as duas experiências. Sem código ou implantação.

## Adendo — campanhas e grupos (28/11/2026)
Documentada limitação de listas tradicionais e Groups API indisponível em Coexistence. Proposta: campanhas básicas autorizadas na oferta comum, avançadas no Business (CRM continua exclusivo), substituir listas antes de conectar número dependente delas ou optar por número separado/link. Comunidades e Business Broadcasts do app precisam teste. Ver docs/10-campanhas-grupos.md. Sem testes reais.

## Lote de FinOps e resiliência — 28/11/2026
Docs 11 e 12 publicados. Propostas: mensalidade inclui uso normal; extras pré-pagos para campanhas/mídia/IA futura se comprovado necessário; Meta faturada separadamente; custos e franquias hipotéticas, sem cobrança implementada. Continuidade: app/Web independente quando Meta disponível, snapshot local somente leitura, sem confirmações offline, fila durável e isolamento de campanhas, backups externos e restore ensaiado. Metas RPO/RTO não validadas nem SLA. Próximos gates: modelar ledger/quotas, testes de carga/falha, orçamento e plano de restore. Nenhuma infraestrutura, código ou teste executado neste lote.

## Decisão D012 — monetização modular (28/11/2026)
Fundador define assinatura acessível como entrada e expansão por upsells/módulos, pacotes e serviços, com proteção de custos. D011 permanece: CRM de conversas exclusivo Business. Portfólio, preços e margens hipotéticos em docs/13-upsells-monetizacao.md; não são oferta definitiva. Instrumentar entitlements, ledger, custo por tenant e limites antes de vender. Nenhuma implementação ou cobrança real.

## D013 — administração bilateral e fiscal (28/11/2026)
Requisito do fundador: CRM/backoffice interno Fluy e painel administrativo do contratante. Documentos 14–16 publicados. Separar CRM interno de CRM de conversas Business (D011), distinguir faturamento SaaS e prestação de serviço do assinante. NFS-e própria obrigatória quando aplicável, independente de plano; módulo de emissão do assinante opcional após validação fiscal/técnica. Simples ME/EPP Emissor Nacional desde 01/11/2026 (Res. 191/2026); certificado/API, regime, competência, custos e reforma 2027 pendentes de contador/homologação. P0 admin básico e trilha; antes de cobrança real, billing, fiscal e conciliação; depois módulo fiscal cliente. Nenhuma conta, certificado, cobrança, emissão ou teste realizado.

## D014 — visão central do produto (28/11/2026)
Fundador define foco no microempreendedor brasileiro, acompanhamento e entendimento do crescimento, automações para autônomos e empresas maiores, agendamento WhatsApp como porta de entrada. Visão e jornada em docs/17-visao-posicionamento.md. D011–D013 preservadas. Próximo: curadoria UX end-to-end, diagnóstico clínica, viabilidade Meta e escopo consolidado; nenhum código ou teste realizado.

## D015 — expansão a vendedores de produtos (28/11/2026)
Fundador propõe incluir comércio; visão ampliada para serviços, produtos e híbridos. Segunda entrada proposta: pedidos/vendas WhatsApp, após validação do agendamento. Evidência Sebrae comércio 28,1% CNPJ pequenos ativos dez/2025. Doc 18 detalha catálogo, estoque transacional, pedidos, fiscal distinto, upsells e gates. Pesquisa de comércio, entrevistas, spike Meta e homologação fiscal pendentes. Nenhum código/teste. Preservar piloto estética e CRM Business exclusivo.

## D016 — gestão integrada e evolução guiada (28/11/2026)
Fundador esclarece produtos e serviços combináveis, orientação para entender métricas e agir/crescer; público micro a médio, grande porte futuro. Fiscal do assinante pós-lançamento, não obrigações próprias. Proposta: comércio básico integrado no lançamento, automação de pedidos avançada depois de validar; não impor segmentação ou segunda assinatura. Doc 19 detalha playbooks, métricas, gates. Substitui segmentação/faseamento comercial anterior onde conflitante. Nenhum código/teste.

## D017 — flexibilidade operacional e monetização (28/11/2026)
Fundador requer agendas separadas e personalizáveis, reuniões e recursos compartilhados; registro financeiro por qualquer meio/canal sem integração obrigatória; equilíbrio entre valor do plano pago e upsells. Doc 20 detalha recursos transacionais, agendas/visões, recebimentos manuais e conciliação, entitlements e gates. Preços/limites e faseamento fino propostos, não aprovados. Nenhuma implementação/teste.

## D018 — nuances de banho e tosa (28/11/2026)
Fundador relata competências e escalas individuais, preferência por profissional e múltiplos pets simultâneos com profissionais diferentes. Doc 21 registra matriz elegibilidade, preferências por beneficiário/serviço, modos conjunto/simultâneo/sequencial, hold e commit atômicos, exceções e validação. Arquitetura preparada desde fundação; automação conjunta antes do piloto veterinário quando testada. Nenhum código/teste.

## D019 — regras condicionais universais (28/11/2026)
Fundador esclarece motor não limitado a pet: duração conforme atributos (ex. raça/porte, 30/60/120 min). Doc 22 especifica atributos tipados, regras versionadas, precedência explícita, fallback seguro, resolução antes de slots, snapshot/commit e testes em segmentos diferentes. P0 duração condicional básica proposta; avançado conforme validação. Nenhum código/teste.

## D020 — jornada, liderança, identidade e pendências (28/11/2026)
Fundador requer templates editáveis, jornada clara ao consumidor, líderes de agenda, CPF para cadastro unificado, alertas e pendências duráveis. Doc 23 detalha fluxo, papéis, ausência, CPF opcional conforme finalidade e sem autenticação por CPF, ficha 360, tarefas e cobrança segura. CRM inbox exclusivo Business, app/Web original não exibe nossos alertas nativamente. Nenhum código/teste; UX e privacidade a validar.

## Etapa 7 — acompanhamento dos exames
Oito itens escolhidos pelo fundador em 22/12/2026 para entrar antes do piloto:
- Enquanto não há resultado publicado, "Alterar" muda a previsão, o responsável ou a data marcada, corrige pet, tipo e data, ou cancela. Corrigir e cancelar pedem motivo; a auditoria guarda o valor anterior.
- "Falta avisar o tutor" reúne resultados publicados até a equipe confirmar o aviso ou o tutor abrir a página. Um aviso vale para todos os resultados prontos do mesmo tutor.
- Exame a fazer tem data marcada. Chegado o dia, aparece em "Hoje"; depois dele, a lista pergunta se já foi feito.
- WhatsApp por unidade, no botão "Falar com a clínica" da página do tutor, inclusive em link vencido.
- Feriados nacionais calculados no banco; a clínica inclui os locais e marca os nacionais em que trabalha. Carnaval e Corpus Christi não são feriados nacionais por lei e ficam por conta dela.
- Aviso de privacidade no rodapé da página do tutor, com texto que a clínica aprova. Sem texto salvo, não aparece.
- Aviso diário às 7h de Brasília: atrasados, vencimentos do dia, exames marcados sem confirmação e resultados sem aviso ao tutor, para cada médico; atrasados da equipe para a administração. Com laboratório responsável, vai para quem registrou. Nenhum e-mail sai sem `APP_URL`, `RESEND_API_KEY` e `MAIL_FROM`; o envio real nunca foi testado.

## Lista pronta de exames e página do tutor por pet
Pedido do fundador em 24/12/2026: mais exames prontos, telas "intuitivas até demais" e ícones fáceis de entender.
- 82 tipos de exame comuns, em dez categorias, entram prontos em toda clínica (`exams.common_types`). O que a clínica já tinha mantém nome, prazo e situação. A clínica edita, inclui e desativa em Configurações, Tipos de exame.
- Prazos iniciais em dias úteis. Os de laboratório partem de tabelas públicas de laboratórios veterinários; os outros são estimativas a confirmar com a clínica.
- No registro: mais usados, busca que aceita outros nomes ("raio x", "ultrassom") e categorias com ícone.
- Página do tutor: todos os exames por pet, cada um com situação e previsão no mesmo cartão; "Sair" no topo. Com um exame só, o resultado abre direto.
- O tutor não é avisado, então pode baixar um lembrete para a própria agenda, sem nome de pet nem de exame.
- No registro, "Já foi feito" e "Ainda vai ser feito" ficam à vista.
- Entrada do tutor com "Primeiro acesso" (CPF) e "Já tenho senha" à vista; "Esqueci a senha" orienta a pedir à clínica, que libera na ficha.
- Migração `20261224230000_exam_catalog`: aplicar antes de publicar a API.

## Registro e página do tutor mais curtos
Escolha do fundador em 24/12/2026, da avaliação do fluxo de cada usuário (itens 1, 2, 7 e 9).
- No registro, escolhido um exame, a busca e as categorias se fecham; "Adicionar outro exame" reabre. Quem fez o exame aparece em botões até seis nomes, e já vem escolhido quando há um só.
- Na lista do tutor, resultado só com o laudo abre com um toque. Com recado, imagens, correção ou laudo pendente, continua passando pela tela do resultado, para nada ficar sem ler.
