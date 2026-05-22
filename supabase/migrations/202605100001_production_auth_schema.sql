create extension if not exists pgcrypto;

do $$ begin
  create type public.user_role as enum ('refugee', 'employer', 'admin');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.application_status as enum (
    'submitted',
    'under_review',
    'shortlisted',
    'interview_scheduled',
    'accepted',
    'rejected'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role public.user_role not null default 'refugee',
  phone text,
  location text,
  language text not null default 'en',
  languages text[] not null default array['English'],
  skills text[] not null default '{}',
  learning text[] not null default '{}',
  education jsonb not null default '[]'::jsonb,
  experience jsonb not null default '[]'::jsonb,
  completed_courses integer not null default 0 check (completed_courses >= 0),
  badges text[] not null default '{}',
  earned_certificates jsonb not null default '[]'::jsonb,
  interests text[] not null default '{}',
  preferred_sectors text[] not null default '{}',
  preferred_opportunity_types text[] not null default '{}',
  bio text,
  summary text,
  work_mode_preference text not null default 'flexible',
  organization_name text,
  organization_description text,
  organization_logo text,
  profile_picture text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.employers (
  id text primary key default gen_random_uuid()::text,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  organization_name text not null,
  description text,
  logo_url text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id text primary key default gen_random_uuid()::text,
  employer_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  company text not null check (char_length(trim(company)) > 0),
  location text not null check (char_length(trim(location)) > 0),
  description text not null check (char_length(trim(description)) > 0),
  type text not null default 'Full-time',
  status text not null default 'active' check (status in ('active', 'draft', 'closed', 'archived')),
  salary text,
  logo text,
  required_skills text[] not null default '{}',
  preferred_skills text[] not null default '{}',
  required_languages text[] not null default '{}',
  category text[] not null default '{}',
  work_mode text not null default 'onsite',
  minimum_experience integer not null default 0 check (minimum_experience >= 0),
  training_requirements text[] not null default '{}',
  preferred_badges text[] not null default '{}',
  location_is_mandatory boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.courses (
  id text primary key default gen_random_uuid()::text,
  title text not null check (char_length(trim(title)) > 0),
  description text not null check (char_length(trim(description)) > 0),
  duration text,
  issuer text not null default 'ProMatchAI Learning Center',
  certificate_name text,
  status text not null default 'active' check (status in ('active', 'draft', 'archived')),
  offline_available boolean not null default false,
  video_url text,
  materials jsonb not null default '[]'::jsonb,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  status public.application_status not null default 'submitted',
  introduction text,
  cover_letter text,
  cv_url text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);

create table if not exists public.shortlists (
  id text primary key default gen_random_uuid()::text,
  opportunity_id text not null references public.jobs(id) on delete cascade,
  candidate_id uuid not null references public.profiles(id) on delete cascade,
  company_id uuid references public.profiles(id) on delete set null,
  note text,
  invitation_status text,
  invitation_note text,
  invited_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, candidate_id)
);

create table if not exists public.notifications (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info',
  read_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.certificates (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id text references public.courses(id) on delete set null,
  course_title text not null,
  certificate_name text not null,
  issuer text not null,
  completed_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at before update on public.jobs
for each row execute function public.set_updated_at();

drop trigger if exists courses_set_updated_at on public.courses;
create trigger courses_set_updated_at before update on public.courses
for each row execute function public.set_updated_at();

drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at before update on public.applications
for each row execute function public.set_updated_at();

drop trigger if exists shortlists_set_updated_at on public.shortlists;
create trigger shortlists_set_updated_at before update on public.shortlists
for each row execute function public.set_updated_at();

create or replace function public.current_user_role()
returns public.user_role
language sql
security definer
set search_path = public
stable
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text := coalesce(new.raw_user_meta_data->>'role', 'refugee');
  safe_role public.user_role := 'refugee';
begin
  if requested_role = 'employer' then
    safe_role := 'employer';
  end if;

  insert into public.profiles (
    id,
    email,
    name,
    role,
    language,
    organization_name
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'name', split_part(coalesce(new.email, ''), '@', 1), 'New user'),
    safe_role,
    coalesce(new.raw_user_meta_data->>'language', 'en'),
    new.raw_user_meta_data->>'organizationName'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.employers enable row level security;
alter table public.jobs enable row level security;
alter table public.courses enable row level security;
alter table public.applications enable row level security;
alter table public.shortlists enable row level security;
alter table public.notifications enable row level security;
alter table public.certificates enable row level security;

drop policy if exists "profiles self or admin read" on public.profiles;
create policy "profiles self or admin read" on public.profiles
for select using (id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "profiles self insert" on public.profiles;
create policy "profiles self insert" on public.profiles
for insert with check (id = auth.uid());

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
for update using (id = auth.uid() or public.current_user_role() = 'admin')
with check (id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "jobs public read active" on public.jobs;
create policy "jobs public read active" on public.jobs
for select using (status = 'active' or employer_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "jobs employer admin write" on public.jobs;
create policy "jobs employer admin write" on public.jobs
for all using (employer_id = auth.uid() or public.current_user_role() = 'admin')
with check (employer_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "courses public read active" on public.courses;
create policy "courses public read active" on public.courses
for select using (status = 'active' or public.current_user_role() = 'admin');

drop policy if exists "courses admin write" on public.courses;
create policy "courses admin write" on public.courses
for all using (public.current_user_role() = 'admin')
with check (public.current_user_role() = 'admin');

drop policy if exists "applications participant read" on public.applications;
create policy "applications participant read" on public.applications
for select using (
  user_id = auth.uid()
  or public.current_user_role() = 'admin'
  or exists (select 1 from public.jobs where jobs.id = applications.job_id and jobs.employer_id = auth.uid())
);

drop policy if exists "applications refugee insert own" on public.applications;
create policy "applications refugee insert own" on public.applications
for insert with check (user_id = auth.uid() and public.current_user_role() = 'refugee');

drop policy if exists "applications owner employer admin update" on public.applications;
create policy "applications owner employer admin update" on public.applications
for update using (
  user_id = auth.uid()
  or public.current_user_role() = 'admin'
  or exists (select 1 from public.jobs where jobs.id = applications.job_id and jobs.employer_id = auth.uid())
);

drop policy if exists "shortlists employer admin read" on public.shortlists;
create policy "shortlists employer admin read" on public.shortlists
for select using (
  candidate_id = auth.uid()
  or public.current_user_role() = 'admin'
  or exists (select 1 from public.jobs where jobs.id = shortlists.opportunity_id and jobs.employer_id = auth.uid())
);

drop policy if exists "shortlists employer admin write" on public.shortlists;
create policy "shortlists employer admin write" on public.shortlists
for all using (
  public.current_user_role() = 'admin'
  or exists (select 1 from public.jobs where jobs.id = shortlists.opportunity_id and jobs.employer_id = auth.uid())
);

drop policy if exists "notifications owner read" on public.notifications;
create policy "notifications owner read" on public.notifications
for select using (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "certificates owner read" on public.certificates;
create policy "certificates owner read" on public.certificates
for select using (user_id = auth.uid() or public.current_user_role() = 'admin');
