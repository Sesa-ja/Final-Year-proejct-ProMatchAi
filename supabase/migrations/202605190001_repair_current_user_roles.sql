update public.profiles
set
  role = 'employer',
  organization_name = coalesce(nullif(organization_name, ''), name),
  data = jsonb_set(
    jsonb_set(
      coalesce(data, '{}'::jsonb),
      '{role}',
      '"employer"'::jsonb,
      true
    ),
    '{userType}',
    '"employer"'::jsonb,
    true
  ),
  updated_at = now()
where lower(email) = 'wasimsadaat11@gmail.com'
   or lower(name) = 'mar jay';

update public.profiles
set
  role = 'admin',
  data = jsonb_set(
    jsonb_set(
      coalesce(data, '{}'::jsonb),
      '{role}',
      '"admin"'::jsonb,
      true
    ),
    '{userType}',
    '"admin"'::jsonb,
    true
  ),
  updated_at = now()
where lower(email) = 'wasimjafarsadaat15@gmail.com'
   or lower(name) = 'wasim jafar'
   or id = '85ee3df4-77aa-4431-baad-a449114c2fd2';

update public.profiles
set
  role = 'refugee',
  organization_name = null,
  data = jsonb_set(
    jsonb_set(
      coalesce(data, '{}'::jsonb),
      '{role}',
      '"refugee"'::jsonb,
      true
    ),
    '{userType}',
    '"refugee"'::jsonb,
    true
  ),
  updated_at = now()
where lower(email) = 'jwasimjafar@gmail.com'
   or lower(name) = 'jafar sadaat';

insert into public.employers (
  id,
  owner_id,
  organization_name,
  description,
  logo_url,
  data,
  updated_at
)
select
  'org-' || id::text,
  id,
  coalesce(nullif(organization_name, ''), name),
  organization_description,
  organization_logo,
  jsonb_build_object(
    'organizationRole',
    'owner',
    'createdFrom',
    'role_repair'
  ),
  now()
from public.profiles
where role = 'employer'
  and (lower(email) = 'wasimsadaat11@gmail.com' or lower(name) = 'mar jay')
on conflict (id) do update
set
  owner_id = excluded.owner_id,
  organization_name = excluded.organization_name,
  description = excluded.description,
  logo_url = excluded.logo_url,
  updated_at = now();
