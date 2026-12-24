# LGPD na central de exames
Escrito em 24/12/2026 a partir da lei e das resoluções citadas. Não é parecer jurídico: o contrato, o aviso de privacidade e os prazos precisam da revisão de um advogado e da aprovação da clínica antes do primeiro dado real.

## Papéis
- **Clínica:** controladora. Decide quais dados cadastrar, por quanto tempo guardar e como responder aos tutores.
- **Fluy:** operador. Trata os dados só para a clínica, seguindo as instruções dela (LGPD, art. 39). É controlador apenas das contas de acesso da equipe, com a clínica.
- **Supabase** (banco, arquivos e login, em São Paulo) e **Cloudflare** (site): suboperadores, empresas de fora do Brasil. A transferência internacional segue a Resolução CD/ANPD 19/2024, com cláusulas-padrão no contrato e informação pública ao titular.

## Registro das operações
Modelo simplificado permitido a agentes de pequeno porte (Resolução CD/ANPD 2/2022, art. 9). O enquadramento de cada empresa como pequeno porte precisa ser confirmado.

| Dados | De quem | Para quê | Base legal proposta | Quem acessa | Prazo |
|---|---|---|---|---|---|
| Nome, WhatsApp, CPF | tutor | achar o cadastro e dar o primeiro acesso | contrato (art. 7º, V) | equipe da clínica; o CPF não volta para a tela | enquanto houver exame guardado |
| Senha de 6 números | tutor | entrar no site | contrato | ninguém: só o hash fica guardado | até o tutor ou a clínica trocar |
| Pets, exames, laudos, imagens, recados | tutor | registrar e entregar resultados | contrato e obrigação do prontuário (art. 7º, II) | quem cuida do exame, recepção, administração e o tutor | definido pela clínica; o prontuário veterinário exige pelo menos 5 anos depois do último atendimento (CFMV 1.321/2020, art. 9º, § 3º) |
| Conversas anotadas | tutor | combinar retorno | legítimo interesse (art. 7º, IX) | equipe que vê o exame | junto com o exame |
| Entradas na página | tutor | segurança e saber se o resultado foi visto | legítimo interesse | clínica, em resumo | 1 ano |
| Tentativas erradas de entrada | quem tentou | impedir adivinhação | legítimo interesse | ninguém: só o hash do número | 1 dia |
| Nome, usuário ou e-mail, permissões, histórico de ações | equipe | acesso e auditoria | contrato e legítimo interesse | administração da clínica | enquanto a clínica usar o Fluy |
| WhatsApp (opcional) | equipe | entregar o acesso e cobrar resultados | legítimo interesse | administração e quem cobra resultados atrasados | até a pessoa sair da equipe |

A limpeza diária (`core.purge_expired`) aplica os prazos de 1 ano e de 1 dia. Exames nunca são apagados sozinhos.

## Pedidos dos tutores (art. 18)
A clínica recebe o pedido, confirma que é o próprio tutor e resolve na ficha dele:
- **Cópia:** “Baixar cópia dos dados”, para quem corrige cadastros e vê todos os exames do tutor. O CPF sai incompleto, e as anotações internas ficam fora. Laudos e imagens o tutor baixa na página dele.
- **Correção:** nome, WhatsApp e CPF.
- **Exclusão:** “Apagar dados”, só para a administração. Leva cadastro, pets, exames, arquivos, conversas e acessos. A auditoria guarda quem apagou, quando e o motivo, sem dados do tutor. Antes, a clínica guarda fora do Fluy o que a lei obriga a manter; se precisar manter, explica o motivo ao tutor em vez de apagar (art. 16, I).
- **Prazo:** responder logo. Para a declaração completa a lei dá 15 dias (art. 19, II).

As [cópias de segurança](copia-de-seguranca.md) feitas antes da exclusão continuam com os dados até vencerem, em 30 dias. A recuperação de uma cópia antiga repete as exclusões registradas nas mais novas.

## Se houver um vazamento ou acesso indevido
1. **Conter:** desativar a conta envolvida em Configurações; trocar as chaves do Supabase e da Cloudflare se elas puderem ter vazado; liberar senha nova aos tutores atingidos.
2. **Preservar:** guardar os registros de acesso e anotar data, hora e quem descobriu. Não apagar nada.
3. **Avisar a clínica na hora:** o Fluy avisa a clínica assim que souber, com o que aconteceu, quais dados e quantas pessoas. Quem comunica à ANPD e aos tutores é a clínica, como controladora.
4. **Decidir a comunicação:** é obrigatória quando pode causar risco ou dano relevante aos titulares (art. 48). O prazo é de 3 dias úteis a partir do conhecimento, para a ANPD e para os tutores; em dobro para agentes de pequeno porte (Resolução CD/ANPD 15/2024).
5. **Registrar:** o que houve, o que foi feito e por que foi ou não comunicado. Guardar por pelo menos 5 anos, mesmo sem comunicação.

## Proteções que existem
Clínicas separadas no banco, cada médico só com os próprios exames, senhas guardadas só como hash, sessão que a página não lê, limite de tentativas por conexão e por conta, auditoria de alterações e arquivos sem endereço público. Verificação em duas etapas da equipe não será feita, por decisão do fundador em 24/12/2026.

## Limites conhecidos
- **Primeiro acesso do tutor:** até ele criar a senha, quem souber o WhatsApp e o CPF entra no lugar dele, inclusive quem fez o cadastro. Se isso acontecer, o tutor não consegue criar a senha e avisa a clínica, que libera outra e encerra os acessos abertos.
- **Leitura de laudos pela equipe** não fica na auditoria.
- **Cópias de segurança** podem ser abertas por quem administra a conta da Cloudflare.

## Falta antes do primeiro dado real
- [ ] Contrato entre Fluy e clínica com cláusulas de operador, suboperadores e transferência internacional.
- [ ] Aviso de privacidade lido e aprovado por quem responde pela clínica.
- [ ] Contato da clínica preenchido em cada unidade, para os pedidos dos tutores.
- [ ] Prazo de guarda dos exames definido pela clínica.
- [ ] Recuperação da [cópia de segurança](copia-de-seguranca.md) ensaiada em um projeto Supabase de verdade.
- [ ] Planos pagos, domínio e repositório privado, nos momentos definidos pelo fundador.
