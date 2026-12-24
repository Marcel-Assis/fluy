-- Imita só o que o Supabase já traz: o esquema auth e um dono de tabelas com BYPASSRLS, sem superusuário.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'fluy_owner') then
    create role fluy_owner nologin bypassrls createrole;
  end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text, last_sign_in_at timestamptz);
grant usage on schema auth to fluy_owner;
grant select, references on auth.users to fluy_owner;
