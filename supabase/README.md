# Banco do Fluy
`migrations/` é a sequência única do banco: `core` (núcleo) e `exams` (central de exames). As migrações até `20261222233000` já estão no projeto Supabase de teste: não editar as existentes, só criar novas.

## Testar
Precisa de um Postgres 16 ou mais novo, local e descartável. Os testes criam e apagam o próprio banco `fluy_test_*` e recusam servidor que não seja local.
```sh
FLUY_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:db
```
Os fluxos no navegador usam a demonstração, com o mesmo banco descartável:
```sh
npm run build && FLUY_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:e2e
```
Na primeira vez, `npx playwright install chromium`, ou `CHROMIUM_PATH` com um Chromium já instalado.

Os testes criam os papéis `fluy_owner` e `fluy_api` no servidor. `tests/bootstrap.sql` imita só o que o Supabase já traz (`auth.users` e um dono com BYPASSRLS); ainda falta testar em um projeto Supabase.

## Clínicas e unidades
- Cada clínica é uma empresa (`core.organizations`). Clínicas diferentes não compartilham nada.
- Uma clínica tem uma ou mais unidades (`core.units`), que compartilham tutores e pets. A clínica pode desligar isso (`core.organizations.share_customers`): cada unidade passa a encontrar só quem ela atendeu, e religar não perde nada.
- Cada exame pertence a uma unidade. A pessoa da equipe só vê exames, laudos e imagens das unidades em que está (`core.membership_units`), ou de todas, com `all_units`.
- Dentro da unidade, cada médico vê só os exames que registrou, fez ou vai enviar. Recepção e administração veem todos, com `exams.view_all`. O link enviado por um médico também mostra ao tutor só os exames desse médico; o enviado por quem vê todos mostra todos (`core.access_links.only_staff`).
- As permissões são da pessoa e valem em todas as unidades dela.
- O tutor recebe um link só e vê os exames dele em todas as unidades.
- A cor da clínica fica em `core.organizations.brand_color`; as telas ajustam o contraste.

## Como o acesso funciona
- O navegador não acessa o banco. A API entra como `fluy_login`, que sozinho não lê nada, e em cada transação assume `fluy_api`, que respeita RLS e não apaga nada. Só `exams.erase_customer` e `core.purge_expired` apagam, com as regras de [LGPD](../docs/exames/lgpd.md).
- `fluy_login` também pode assumir `fluy_backup`, que lê todas as empresas só pelas funções do esquema `backup`. Nenhuma rota do site usa esse papel. Ver [cópia de segurança](../docs/exames/copia-de-seguranca.md).
- Equipe: a API valida o login e chama `core.set_staff_context(empresa, usuário)` no início de cada transação. Sem isso, nenhuma linha aparece.
- Tutor: a API usa só `core.open_access_link`, `core.enter_customer`, `core.close_customer_session`, `exams.portal_exams`, `exams.portal_changes`, `exams.portal_file` e `exams.open_result`. A empresa vem do link, nunca do pedido.
- Do link e da sessão, o banco guarda apenas o hash. O código fixo do tutor (`core.customer_codes`) fica legível, porque vai em toda mensagem; a API só chega a ele por função, e a defesa é o limite de tentativas em `core.enter_customer`. A senha que o tutor cria (`core.customer_passwords`) fica só como hash bcrypt, pela extensão `pgcrypto`, no esquema `extensions`.
- Arquivos: `exams.add_report` e `exams.add_image` definem o caminho no armazenamento. A API só as chama depois de verificar o arquivo e desfaz o registro se ele não for guardado.

| Código | Significado para a tela |
|---|---|
| `FL001` | mais de um cadastro possível para o celular; a pessoa escolhe |
| `FL002` | o pet já tem este exame hoje; pedir confirmação |
| `FL003` | outra pessoa alterou o registro; recarregar |
| `FL004` | mesma chave de envio com dados diferentes |
| `42501` | sem permissão ou registro de outra empresa |
| `22023` | dado inválido |

## Ligar em um projeto Supabase
As tabelas e regras foram criadas e conferidas no projeto de teste; login, arquivos e API ainda não foram testados nele. Passo a passo em [publicar o ambiente de teste](../docs/publicacao-teste.md). O que o código espera:
- E-mail de nova senha: o link do modelo precisa ser `{{ .SiteURL }}/senha#recovery:{{ .TokenHash }}`. O cadastro aberto fica desligado: contas são criadas pela administração, com senha provisória, pela chave `SUPABASE_SECRET_KEY`.
- Primeira pessoa de cada clínica: criar a conta no painel do Supabase e rodar, como dono do banco, o SQL abaixo. As demais são criadas em Configurações.
```sql
begin;
with clinic as (insert into core.organizations (name) values ('Clínica Exemplo') returning id),
  module as (insert into core.organization_modules (organization_id, module) select id, 'exams' from clinic),
  unit as (insert into core.units (organization_id, name) select id, 'Unidade Centro' from clinic),
  person as (insert into core.memberships (organization_id, user_id, display_name, all_units)
    select c.id, u.id, 'Pessoa Exemplo', true from clinic c, auth.users u where u.email = 'pessoa@exemplo.test' returning organization_id, user_id)
select * from person;
insert into core.membership_permissions (organization_id, user_id, permission)
select m.organization_id, m.user_id, p from core.memberships m join auth.users u on u.id = m.user_id,
  unnest(array['exams.view','exams.view_all','exams.register','exams.manage','exams.publish','core.links','core.customers','core.manage']) p
where u.email = 'pessoa@exemplo.test' on conflict do nothing;
commit;
```
