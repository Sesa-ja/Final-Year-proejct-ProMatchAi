drop policy if exists "employers owner admin read" on public.employers;
create policy "employers owner admin read" on public.employers
for select using (
  owner_id = auth.uid()
  or public.current_user_role() = 'admin'
);

drop policy if exists "employers owner admin write" on public.employers;
create policy "employers owner admin write" on public.employers
for all using (
  owner_id = auth.uid()
  or public.current_user_role() = 'admin'
)
with check (
  owner_id = auth.uid()
  or public.current_user_role() = 'admin'
);

insert into public.employers (
  id,
  owner_id,
  organization_name,
  description,
  logo_url,
  data,
  created_at,
  updated_at
)
select
  'org-' || id::text,
  id,
  coalesce(nullif(organization_name, ''), name),
  organization_description,
  organization_logo,
  jsonb_set(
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
  created_at,
  now()
from public.profiles
where role = 'employer'
  and coalesce(nullif(organization_name, ''), name) is not null
on conflict (id) do update
set
  owner_id = excluded.owner_id,
  organization_name = excluded.organization_name,
  description = excluded.description,
  logo_url = excluded.logo_url,
  data = excluded.data,
  updated_at = now();
