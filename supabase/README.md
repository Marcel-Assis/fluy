# Banco do Fluy
`migrations/` é a sequência única do banco: `core` (núcleo) e `exams` (central de exames). Nada foi aplicado em um projeto remoto.

## Testar
Precisa de um Postgres 16 ou mais novo, local e descartável. Os testes criam e apagam o próprio banco `fluy_test_*` e recusam servidor que não seja local.
```sh
FLUY_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:db
```
Os testes criam os papéis `fluy_owner` e `fluy_api` no servidor. `tests/bootstrap.sql` imita só o que o Supabase já traz (`auth.users` e um dono com BYPASSRLS); ainda falta testar em um projeto Supabase.

## Clínicas e unidades
- Cada clínica é uma empresa (`core.organizations`). Clínicas diferentes não compartilham nada.
- Uma clínica tem uma ou mais unidades (`core.units`), que compartilham tutores e pets. A clínica pode desligar isso (`core.organizations.share_customers`): cada unidade passa a encontrar só quem ela atendeu, e religar não perde nada.
- Cada exame pertence a uma unidade. A pessoa da equipe só vê exames, laudos e imagens das unidades em que está (`core.membership_units`), ou de todas, com `all_units`.
- As permissões são da pessoa e valem em todas as unidades dela.
- O tutor recebe um link só e vê os exames dele em todas as unidades.
- A cor da clínica fica em `core.organizations.brand_color`; as telas ajustam o contraste.

## Como o acesso funciona
- O navegador não acessa o banco. A API entra com o papel `fluy_api`, que respeita RLS e não apaga nada.
- Equipe: a API valida o login e chama `core.set_staff_context(empresa, usuário)` no início de cada transação. Sem isso, nenhuma linha aparece.
- Tutor: a API usa só `core.open_access_link`, `core.confirm_access_link`, `exams.portal_exams` e `exams.portal_file`. A empresa vem do link, nunca do pedido.
- Do link e da sessão, o banco guarda apenas o hash.
- Arquivos: `exams.add_report` e `exams.add_image` definem o caminho no armazenamento. A API só as chama depois de verificar o arquivo e desfaz o registro se ele não for guardado.

| Código | Significado para a tela |
|---|---|
| `FL001` | mais de um cadastro possível para o celular; a pessoa escolhe |
| `FL002` | o pet já tem este exame hoje; pedir confirmação |
| `FL003` | outra pessoa alterou o registro; recarregar |
| `FL004` | mesma chave de envio com dados diferentes |
| `42501` | sem permissão ou registro de outra empresa |
| `22023` | dado inválido |
