# Publicar o ambiente de teste
Somente dados fictícios e planos gratuitos. Publicar depende de autorização do fundador. Senhas, chaves e endereços do ambiente nunca entram neste repositório.

## Ordem
1. **Migrações:** aplicar em ordem as que faltarem no projeto Supabase de teste. Depois de aplicada, uma migração não muda mais.
2. **Senha do banco:** o dono do projeto define a senha de `fluy_login` no SQL Editor do Supabase: `alter role fluy_login password '...'`.
3. **Hyperdrive:** criar a configuração na Cloudflare com a conexão direta do Supabase, usuário `fluy_login` e a senha do passo 2, com o **cache de consultas desligado**. O cache vem ligado e não distingue quem está pedindo: ligado, poderia mostrar a uma pessoa dados de outra. Conferir isso antes de publicar.
4. **Worker:** incluir em `apps/api/wrangler.jsonc` a ligação `HYPERDRIVE` com o identificador criado. A publicação é feita pelo Workers Builds, iniciada à mão: enviar código para a `main` não publica sozinho.
5. **Variáveis do Worker:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e, como segredo, `SUPABASE_SECRET_KEY`. Sem `APP_URL`, `RESEND_API_KEY` e `MAIL_FROM`, nenhum e-mail do aviso diário sai.
6. **Supabase Auth:** desligar o cadastro aberto e definir o endereço do site.
7. **Primeira pessoa:** criar a clínica fictícia e a administração com o SQL de [supabase/README.md](../supabase/README.md#ligar-em-um-projeto-supabase).

## Conferir depois de publicar
- `/api/health` responde, e uma pessoa sem login não vê nenhum exame.
- Registrar, enviar o laudo, avisar o tutor e abrir o link em iPhone e Android, com download do PDF.
- Um médico não vê o exame de outro; uma segunda clínica fictícia não vê nada da primeira.
- O plano gratuito da Cloudflare limita o processamento a 10 ms por pedido: começar com arquivos pequenos e observar falhas.
