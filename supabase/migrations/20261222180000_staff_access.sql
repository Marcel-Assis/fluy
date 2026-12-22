-- Cor da empresa nas telas dela e a lista de empresas de quem acabou de entrar.
alter table core.organizations add column brand_color text check (brand_color ~ '^#[0-9a-f]{6}$');

-- Chamada antes de haver empresa escolhida, por isso não passa pela RLS. Só devolve as empresas da própria pessoa.
create function core.staff_organizations(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'brandColor', o.brand_color, 'person', m.display_name,
    'units', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name) order by u.name, u.id), '[]') from core.units u
      where u.organization_id = o.id and u.active and (m.all_units or exists (select 1 from core.membership_units x
        where x.organization_id = o.id and x.user_id = m.user_id and x.unit_id = u.id))),
    'permissions', (select coalesce(jsonb_agg(p.permission order by p.permission), '[]') from core.membership_permissions p
      where p.organization_id = o.id and p.user_id = m.user_id
        and (split_part(p.permission, '.', 1) = 'core' or exists (select 1 from core.organization_modules x
          where x.organization_id = o.id and x.module = split_part(p.permission, '.', 1))))
  ) order by o.name, o.id), '[]')
  from core.memberships m join core.organizations o on o.id = m.organization_id
  where m.user_id = p_user and m.active and o.active
$$;
revoke all on function core.staff_organizations(uuid) from public;
grant execute on function core.staff_organizations(uuid) to fluy_api;
