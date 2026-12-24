# Central de exames — escopo do primeiro módulo
22/12/2026. Prioridade vigente do Fluy (D024). Piloto: uma clínica veterinária. Este repositório é público: não registrar aqui o nome da clínica nem dados reais.

## Problema
Médicos esquecem de enviar exames ou não sabem quais estão pendentes. O tutor não sabe em que pé está o exame do pet.

## Escopo do piloto
| ID | Requisito | Origem |
|---|---|---|
| EX01 | Médico ou recepção registra o exame com o mínimo: celular do tutor, pet e tipo de exame. | fundador |
| EX02 | Um tutor pode ter vários pets; cadastro existente é reaproveitado pelo celular. | fundador |
| EX03 | Painel do médico separa atrasados, vencem hoje, no prazo e enviados. | fundador |
| EX04 | Recepção tem login próprio e permissões próprias, e pode registrar e enviar no lugar do médico. | fundador |
| EX05 | Tutor abre um link recebido no WhatsApp e acompanha o andamento até o resultado. | fundador, D025 |
| EX06 | Tutor vê o laudo e as imagens, quando houver. | fundador |
| EX10 | Resultado pode sair só com imagens; se o laudo vier depois, o exame continua pendente até ele ser enviado. | proposta de 24/12/2026 |
| EX07 | Prazo calculado pelo tipo de exame, com dias úteis e feriados da clínica. | já existe no código de origem |
| EX08 | Laudo errado pode ser retirado ou substituído, com histórico. | já existe no código de origem |
| EX09 | Aviso diário ao médico com atrasados e vencimentos do dia, por e-mail. | fundador; envio depende de domínio |

Nome do tutor é opcional no registro e pode ser completado depois (proposta). Fora do piloto: CPF obrigatório, prontuário, IA, integração com laboratório, envio automático por WhatsApp.

## Acesso do tutor por link (D025)
Desde 24/12/2026 o caminho principal é a entrada com WhatsApp e CPF no primeiro acesso e, depois, com a senha que o tutor criou (D027 e D028, em [decisões](../mvp/decisoes.md)). O link continua valendo, como reserva.

Decidido pelo fundador: a equipe informa só o celular e o tutor entra por link enviado no WhatsApp. Enquanto o WhatsApp do Fluy não existir, a recepção envia a mensagem pronta com um toque.

Regras técnicas propostas (P026):
- Link com código aleatório longo; o banco guarda apenas o hash. Nada de CPF, celular ou número sequencial no endereço.
- O link pertence a um tutor em uma clínica e mostra só os exames dele. Tem validade, pode ser cancelado e reenviado pela equipe.
- Abrir a página não consome o link, porque o WhatsApp a visita para montar a prévia. A prévia não mostra nome, pet nem exame.
- Página fora de buscadores e sem vazar o endereço a outros sites; acessos registrados.
- O link abre direto, sem login nem confirmação do nome do pet (fundador, 22/12/2026). Quem tiver o link vê os exames. Celular digitado errado é o maior risco: a tela mostra o número para conferência antes do envio, e trocar o celular cancela os links anteriores.
- O mesmo celular em dois tutores não junta cadastros automaticamente.

## Decisões em aberto
| Tema | Quem decide | Situação |
|---|---|---|
| Antivírus dos arquivos | fundador | decidido em 22/12/2026: só conferência de formato, ver P029 em [decisões](../mvp/decisoes.md) |
| Repositórios públicos ou privados | fundador | decidido em 22/12/2026: privados depois dos testes e do desenvolvimento inicial, ver P032 |
| Validade do link e prazo de guarda dos exames | fundador e clínica | a definir |
| Formatos de imagem, inclusive DICOM | clínica | levantar o que os aparelhos exportam |
| Contratos e papéis da LGPD | fundador e clínica | antes de qualquer dado real; ponto de partida em [LGPD](lgpd.md) |

## Antes de usar dados reais
Isolamento entre clínicas testado, envio e leitura de arquivos testados de ponta a ponta, link cancelado sem acesso, cópia de segurança restaurada em ensaio, aviso de privacidade aprovado e autorização da clínica. Lista completa em [LGPD](lgpd.md#falta-antes-do-primeiro-dado-real).

Como o código chega aqui: [plano de migração](migracao.md). Organização: [arquitetura dos módulos](../arquitetura-modulos.md).
