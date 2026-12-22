-- Papel com que a API entra no banco. Sozinho não lê nada: em cada transação, a API assume fluy_api.
-- Nasce sem senha, então ninguém entra até o dono do projeto definir uma.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'fluy_login') then
    create role fluy_login login noinherit nobypassrls;
  end if;
end $$;
grant fluy_api to fluy_login with inherit false, set true;
