-- Lista pronta de exames comuns, separada por categoria. A clínica muda nome e prazo, inclui outros e desativa os que não usa.
alter table exams.exam_types
  add column category text not null default 'other'
    check (category in ('imaging', 'heart', 'blood', 'hormones', 'urine_stool', 'infections', 'tissue', 'skin', 'eyes', 'other')),
  -- Outros nomes do mesmo exame, separados por vírgula, para a busca.
  add column also text not null default '' check (length(also) <= 300);

-- Prazos iniciais, em dias úteis. Os de laboratório partem de tabelas públicas de laboratórios veterinários; os outros são estimativas.
create function exams.common_types() returns table (category text, name text, days integer, also text)
language sql immutable set search_path = '' as $$
  values
    ('imaging', 'Radiografia', 2, 'raio x, raio-x, raios x, rx'),
    ('imaging', 'Ultrassom abdominal', 2, 'ultrassom, ultrassonografia, ultrassonografia abdominal, usg, us abdominal'),
    ('imaging', 'Ultrassom gestacional', 1, 'ultrassonografia gestacional, prenhez, gestação'),
    ('imaging', 'Ultrassom cervical', 2, 'ultrassonografia cervical, pescoço, tireoide'),
    ('imaging', 'Ultrassom ocular', 2, 'ultrassonografia ocular, olho'),
    ('imaging', 'Tomografia', 3, 'tomografia computadorizada, tc'),
    ('imaging', 'Ressonância magnética', 5, 'ressonância, rm'),
    ('imaging', 'Endoscopia', 2, 'endoscopia digestiva, estômago'),
    ('imaging', 'Colonoscopia', 2, 'intestino'),
    ('imaging', 'Rinoscopia', 2, 'nariz'),
    ('imaging', 'Broncoscopia', 2, 'pulmão, traqueia'),
    ('heart', 'Eletrocardiograma', 1, 'ecg, eletro'),
    ('heart', 'Ecocardiograma', 2, 'eco, ecodopplercardiograma, ultrassom do coração'),
    ('heart', 'Holter', 5, 'holter 24 horas, holter 24h'),
    ('heart', 'Pressão arterial', 0, 'aferição de pressão, pas'),
    ('heart', 'Avaliação cardiológica pré-anestésica', 1, 'risco cirúrgico, pré-operatório'),
    ('blood', 'Hemograma', 1, 'hemograma completo, exame de sangue, plaquetas'),
    ('blood', 'Bioquímico', 1, 'bioquímica, perfil bioquímico, exame de sangue, ureia, alt, tgp, fosfatase alcalina'),
    ('blood', 'Função renal', 1, 'perfil renal, rim, ureia, creatinina'),
    ('blood', 'Função hepática', 1, 'perfil hepático, fígado, alt, ast, tgp, tgo, ggt, fosfatase alcalina'),
    ('blood', 'Perfil pré-operatório', 1, 'pré-operatório, pré-cirúrgico'),
    ('blood', 'SDMA', 3, 'rim'),
    ('blood', 'Glicemia', 0, 'glicose, curva glicêmica, diabetes'),
    ('blood', 'Frutosamina', 3, 'diabetes'),
    ('blood', 'Colesterol e triglicerídeos', 1, 'perfil lipídico, colesterol, triglicérides'),
    ('blood', 'Eletrólitos', 1, 'sódio, potássio, cálcio, fósforo, ionograma'),
    ('blood', 'Lipase pancreática', 3, 'lipase, pancreatite, pli, cpl, fpl'),
    ('blood', 'Hemogasometria', 0, 'gasometria'),
    ('blood', 'Coagulograma', 1, 'coagulação, tp, ttpa'),
    ('blood', 'Tipagem sanguínea', 3, 'tipo de sangue, transfusão'),
    ('blood', 'Reticulócitos', 1, 'anemia'),
    ('hormones', 'T4 total', 3, 'tireoide'),
    ('hormones', 'T4 livre', 3, 'tireoide'),
    ('hormones', 'TSH', 3, 'tireoide'),
    ('hormones', 'Cortisol', 3, 'cortisol basal'),
    ('hormones', 'Supressão com dexametasona', 3, 'cushing, cortisol'),
    ('hormones', 'Estimulação com ACTH', 4, 'acth, cushing, addison, cortisol'),
    ('hormones', 'Progesterona', 5, 'cio, reprodução'),
    ('hormones', 'Insulina', 5, 'diabetes'),
    ('urine_stool', 'Urina', 1, 'urinálise, eas, urina tipo 1, exame de urina'),
    ('urine_stool', 'Relação proteína/creatinina urinária', 1, 'upc, rpc, rim'),
    ('urine_stool', 'Cultura de urina', 7, 'urocultura, urocultura com antibiograma, antibiograma'),
    ('urine_stool', 'Análise de cálculo urinário', 25, 'urólito, pedra'),
    ('urine_stool', 'Fezes', 1, 'parasitológico de fezes, coproparasitológico, exame de fezes, vermes'),
    ('urine_stool', 'Giárdia', 1, 'snap giardia, fezes'),
    ('urine_stool', 'Cultura de fezes', 7, 'coprocultura, antibiograma'),
    ('infections', 'Cinomose', 2, 'teste rápido'),
    ('infections', 'Parvovirose', 3, 'parvovírus, teste rápido'),
    ('infections', 'FIV e FeLV', 1, 'fiv/felv, fiv felv, aids felina, leucemia felina, teste rápido'),
    ('infections', 'Leishmaniose', 6, 'calazar'),
    ('infections', 'Erliquiose', 5, 'ehrlichia, doença do carrapato'),
    ('infections', 'Teste rápido 4DX', 1, '4dx, doença do carrapato, ehrlichia, anaplasma, lyme, dirofilaria'),
    ('infections', 'Pesquisa de hemoparasitas', 1, 'hemoparasitas, babesia, doença do carrapato'),
    ('infections', 'Dirofilariose', 2, 'dirofilaria, verme do coração'),
    ('infections', 'Leptospirose', 7, 'leptospira'),
    ('infections', 'Toxoplasmose', 5, 'toxoplasma'),
    ('infections', 'PIF', 7, 'peritonite infecciosa felina, coronavírus'),
    ('infections', 'PCR', 5, 'biologia molecular'),
    ('infections', 'Cultura e antibiograma', 7, 'cultura bacteriana, antibiograma, bactéria'),
    ('infections', 'Hemocultura', 12, 'cultura de sangue'),
    ('tissue', 'Citologia', 7, 'caaf, paaf, punção, nódulo, tumor'),
    ('tissue', 'Histopatológico', 15, 'biópsia, histopatologia, tumor'),
    ('tissue', 'Imuno-histoquímica', 20, 'imunohistoquímica, tumor'),
    ('tissue', 'Mielograma', 7, 'medula'),
    ('tissue', 'Análise de líquido cavitário', 3, 'derrame, efusão, ascite'),
    ('tissue', 'Análise de líquor', 3, 'líquido cefalorraquidiano, lcr'),
    ('skin', 'Raspado de pele', 1, 'raspado cutâneo, sarna, ácaro'),
    ('skin', 'Citologia de pele', 1, 'malassezia'),
    ('skin', 'Citologia de ouvido', 1, 'otite, citologia otológica, orelha'),
    ('skin', 'Cultura de fungos', 30, 'cultura fúngica, micose, fungo, dermatófitos'),
    ('skin', 'Cultura de ouvido', 7, 'otocultura, otite, orelha'),
    ('skin', 'Esporotricose', 30, 'sporothrix, fungo'),
    ('skin', 'Teste de alergia', 10, 'alérgico, ige, atopia'),
    ('eyes', 'Teste de Schirmer', 0, 'lágrima, olho seco'),
    ('eyes', 'Pressão do olho', 0, 'tonometria, glaucoma, pressão intraocular'),
    ('eyes', 'Fluoresceína', 0, 'úlcera de córnea'),
    ('eyes', 'Fundo de olho', 0, 'fundoscopia, oftalmoscopia, retina'),
    ('eyes', 'Eletrorretinograma', 2, 'erg, retina, catarata'),
    ('other', 'Eletroencefalograma', 3, 'eeg, convulsão'),
    ('other', 'Teste genético', 20, 'dna'),
    ('other', 'Exame toxicológico', 10, 'toxicológico, intoxicação, veneno'),
    ('other', 'Necropsia', 30, 'necrópsia')
$$;

-- O que a clínica já cadastrou, mesmo com outro nome conhecido, mantém nome, prazo e situação e só ganha a categoria.
create function exams.add_common_types(p_organization uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update exams.exam_types t set category = c.category, also = c.also
  from exams.common_types() c
  where t.organization_id = p_organization and t.category = 'other' and t.also = '' and core.name_key(t.name) = core.name_key(c.name);
  -- Um nome alternativo pode servir a mais de um exame da lista; vale o primeiro.
  update exams.exam_types t set category = c.category, also = c.name || ', ' || c.also
  from (select distinct on (core.name_key(trim(a.name))) core.name_key(trim(a.name)) as key, l.category, l.name, l.also
    from (select row_number() over () as position, x.* from exams.common_types() x) l, unnest(string_to_array(l.also, ',')) as a(name)
    order by core.name_key(trim(a.name)), l.position) c
  where t.organization_id = p_organization and t.category = 'other' and t.also = '' and core.name_key(t.name) = c.key;
  insert into exams.exam_types (organization_id, name, days, business_days, category, also)
  select p_organization, c.name, c.days, true, c.category, c.also from exams.common_types() c
  where not exists (select 1 from exams.exam_types t where t.organization_id = p_organization
    and (core.name_key(t.name) = core.name_key(c.name) or t.also like c.name || ', %'))
  on conflict do nothing;
end $$;

-- Clínica nova já começa com a lista.
create function exams.start_with_common_types() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform exams.add_common_types(new.organization_id);
  return null;
end $$;
create trigger start_with_common_types after insert on core.organization_modules
  for each row when (new.module = 'exams') execute function exams.start_with_common_types();
select exams.add_common_types(organization_id) from core.organization_modules where module = 'exams';

create or replace function exams.administration() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := core.current_organization();
begin
  perform core.require_permission('core.manage');
  return jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'days', days, 'businessDays', business_days, 'active', active, 'category', category) order by active desc, name), '[]')
      from exams.exam_types where organization_id = org),
    'professionals', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'userId', p.user_id, 'active', p.active,
        'open', (select count(*) from exams.exams e where e.organization_id = org and e.professional_id = p.id and (e.stage in ('requested', 'processing') or e.report_pending))) order by p.active desc, p.name), '[]')
      from exams.professionals p where p.organization_id = org and not p.retired),
    'laboratories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active) order by active desc, name), '[]')
      from exams.laboratories where organization_id = org),
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'description', d.description, 'national', d.national, 'works', d.works) order by d.day), '[]') from (
      select h.day, h.description, false as national, false as works from exams.holidays h where h.organization_id = org and not h.works
      union all
      select n.day, n.description, true, h.day is not null
      from generate_series(extract(year from now())::integer, extract(year from now())::integer + 1) y, exams.national_holidays(y) n
      left join exams.holidays h on h.organization_id = org and h.day = n.day
      where (h.day is null or h.works) and n.day between current_date and current_date + 365) d));
end $$;

-- Sem p_category, a API publicada antes desta mudança continua funcionando.
drop function exams.save_type(uuid, text, integer, boolean, boolean);
create function exams.save_type(p_id uuid, p_name text, p_days integer, p_business_days boolean, p_active boolean, p_category text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := core.current_organization();
  result uuid := coalesce(p_id, gen_random_uuid());
begin
  perform core.require_permission('core.manage');
  if p_id is null then
    insert into exams.exam_types (organization_id, id, name, days, business_days, category)
    values (org, result, trim(p_name), p_days, p_business_days, coalesce(p_category, 'other'));
  else
    update exams.exam_types set name = trim(p_name), days = p_days, business_days = p_business_days, active = p_active, category = coalesce(p_category, category)
    where organization_id = org and id = p_id;
    if not found then raise exception using errcode = '42501', message = 'Tipo indisponível'; end if;
  end if;
  perform core.audit('exam_type', result, case when p_id is null then 'created' else 'updated' end, null,
    jsonb_build_object('days', p_days, 'business_days', p_business_days, 'active', p_active));
  return result;
end $$;

revoke all on function exams.common_types(), exams.add_common_types(uuid), exams.start_with_common_types(), exams.save_type(uuid, text, integer, boolean, boolean, text) from public;
grant execute on function exams.save_type(uuid, text, integer, boolean, boolean, text) to fluy_api;
