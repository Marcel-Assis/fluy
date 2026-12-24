# Cópia de segurança
Escrito em 24/12/2026. O plano gratuito do Supabase não faz cópia do banco, e nenhum plano dele copia os arquivos. Por isso o Fluy faz a sua, sem serviço pago.

## O que é copiado
- **Banco**, uma vez por dia: `banco/AAAA-MM-DD.json`, com uma linha por tabela e uma final que prova que a cópia está inteira. Tabela nova nos esquemas `core` e `exams` entra sozinha; esquema novo precisa entrar em `backup.dump()`, e um teste cobra.
- **Laudos e imagens**, a cada hora, só os que faltam: `arquivos/<chave>`. Cada um é conferido pelo SHA-256 guardado no banco. São 25 por hora, por causa do limite do plano gratuito da Cloudflare.
- **Fora da cópia:** senhas da equipe (ficam no servidor de login), sessões abertas, travas de tentativas e chaves de repetição.

Tudo vai para o balde privado `fluy-backups`, no R2 da Cloudflare, outra empresa que não o Supabase. O R2 não cobra até 10 GB por mês, somados todos os baldes da conta.

Nas três primeiras execuções, a tarefa usou de 14 a 34 ms de processamento, acima dos 10 ms do plano gratuito da Cloudflare. Ela tolera excessos, mas pode passar a interromper a cópia; nesse caso o alerta dispara, e a saída é o plano pago.

## Prazos
- Cópias do banco vencem em 30 dias, e só são apagadas depois que uma nova deu certo.
- Um arquivo apagado do sistema continua na cópia por 30 dias. Isso protege de uma exclusão por engano e vale também para o tutor que pediu para apagar os dados.
- Pode se perder até um dia de cadastros e até uma hora de arquivos.

## Quem consegue abrir
Quem administra a conta da Cloudflare consegue abrir as cópias, que têm os mesmos dados do banco. Mantenha ali só quem precisa. No banco, a leitura é de um papel próprio (`fluy_backup`), que as rotas do site não usam.

## Alerta
`.github/workflows/vigia.yml` consulta `/api/health/backup` duas vezes por hora; o GitHub pode atrasar ou pular algumas. Se o site ou o banco não responder, ou se uma cópia passar de 30 horas de atraso, abre um chamado no GitHub em nome do dono do repositório, que recebe o aviso por e-mail. O chamado não tem dado de clínica e fecha sozinho quando tudo volta. A administração vê a data da última cópia em Configurações, Clínica.

O GitHub desliga tarefas agendadas de repositórios públicos depois de 60 dias sem nenhuma mudança. Se isso acontecer, religue em Actions, Vigia.

### Quando o alerta chegar
1. Abra o site. Se não abrir, veja na Cloudflare a última publicação e no Supabase se o projeto está pausado (o gratuito pausa após uma semana sem uso).
2. Se o site abre e a cópia está atrasada, veja o erro em Cloudflare, `fluy-teste`, Logs. A cópia tenta de novo a cada hora.
3. "Arquivo(s) sem cópia" que se repete: o arquivo sumiu do Supabase ou está diferente do que foi enviado. Descubra qual em `backup.files_to_copy` antes de qualquer outra coisa.

## Recuperar
Para um **projeto Supabase novo e vazio**. Nunca por cima de um banco com dados: o roteiro recusa.
1. Crie o projeto, aplique todas as migrações do repositório e crie o balde privado `exams` ([supabase/README.md](../../supabase/README.md)).
2. Baixe o balde `fluy-backups` inteiro para uma pasta, por exemplo com o rclone e uma chave do R2 só de leitura. Apague a pasta no fim: ela tem dados pessoais.
3. Rode, com as variáveis do projeto **novo** só no terminal:
   `DATABASE_URL=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/restore.ts <pasta> [AAAA-MM-DD]`
   Sem data, usa a cópia mais nova. Com uma data antiga, repete as exclusões de tutores que as cópias mais novas registram.
4. Aponte o Hyperdrive e as variáveis da Cloudflare para o projeto novo ([publicação](../publicacao-teste.md)).
5. A equipe volta sem senha, porque a antiga não vai na cópia. Crie uma senha provisória para a primeira pessoa da administração no painel do Supabase; ela cria as dos outros em Configurações, Equipe. Os tutores entram com a senha de sempre.
6. Se um tutor foi apagado depois da última cópia, repita a exclusão.

Ensaiado em 24/12/2026 só localmente, com dados fictícios: `npm run test:db` copia, apaga um tutor, recupera em outro banco e compara tabela por tabela. O roteiro inteiro rodou contra um login e um armazenamento de mentira. A primeira cópia no ambiente de teste, em 24/12/2026, saiu completa: 27 tabelas e 5 arquivos. **Falta** ensaiar a recuperação com um projeto Supabase de verdade, antes do primeiro dado real.
