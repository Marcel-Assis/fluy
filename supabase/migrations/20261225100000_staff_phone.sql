-- WhatsApp opcional de quem é da equipe, para a recepção abrir direto a conversa de quem deve um resultado.
-- Fica fora de core.memberships, que toda a equipe lê: só as funções abaixo alcançam o número.
create table core.member_phones (
  organization_id uuid not null,
  user_id uuid not null,
  phone text not null check (phone ~ '^[1-9]{2}9[0-9]{8}$'),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references core.memberships (organization_id, user_id) on delete cascade
);
alter table core.member_phones enable row level security;
alter table core.member_phones force row level security;
revoke all on core.member_phones from public;

-- Guarda, troca ou, com nulo, apaga o número.
create function core.set_member_phone(p_user uuid, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  before text;
begin
  perform core.require_permission('core.manage');
  perform 1 from core.memberships where organization_id = org and user_id = p_user and removed_at is null for update;
  if not found then raise exception using errcode = '42501', message = 'Pessoa indisponível'; end if;
  select phone into before from core.member_phones where organization_id = org and user_id = p_user;
  if before is not distinct from p_phone then return; end if;
  if p_phone is null then
    delete from core.member_phones where organization_id = org and user_id = p_user;
  else
    insert into core.member_phones (organization_id, user_id, phone) values (org, p_user, p_phone)
    on conflict (organization_id, user_id) do update set phone = excluded.phone;
  end if;
  -- O número não vai para a auditoria.
  perform core.audit('member', p_user, 'phone_changed');
end $$;

-- Números da equipe, para quem administra: {"pessoa": "celular"}.
create function core.member_phones() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform core.require_permission('core.manage');
  return (select coalesce(jsonb_object_agg(user_id, phone), '{}') from core.member_phones where organization_id = core.current_organization());
end $$;

-- Números de quem pode dever resultado, só para quem cobra: {"profissional": "celular"}. Vazio para os outros.
create function exams.chase_phones() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  staff uuid := core.require_permission('exams.view_all');
begin
  if not exists (select 1 from core.membership_permissions where organization_id = org and user_id = staff and permission = 'core.links') then return '{}'; end if;
  return (select coalesce(jsonb_object_agg(p.id, m.phone), '{}') from exams.professionals p
    join core.member_phones m on m.organization_id = p.organization_id and m.user_id = p.user_id where p.organization_id = org);
end $$;

-- Quem sai da equipe leva o número junto.
create function core.forget_member_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from core.member_phones where organization_id = new.organization_id and user_id = new.user_id;
  return new;
end $$;
create trigger member_phone_removed after update of removed_at on core.memberships
for each row when (old.removed_at is null and new.removed_at is not null) execute function core.forget_member_phone();

revoke all on function core.set_member_phone(uuid, text), core.member_phones(), exams.chase_phones(), core.forget_member_phone() from public;
grant execute on function core.set_member_phone(uuid, text), core.member_phones(), exams.chase_phones() to fluy_api;
