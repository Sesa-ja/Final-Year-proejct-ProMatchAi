do $$
begin
  if to_regprocedure('public.current_user_role()') is null then
    execute $fn$
      create function public.current_user_role()
      returns text
      language sql
      security definer
      set search_path = public
      stable
      as $body$
        select role::text from public.profiles where id = auth.uid()
      $body$
    $fn$;
  end if;
end;
$$;

create table if not exists public.refugee_verifications (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  refugee_id_number text not null,
  document_url text,
  document_name text,
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'additional_info_required', 'approved', 'rejected')),
  admin_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.course_enrollments (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  access_type text not null default 'paid' check (access_type in ('free_refugee', 'paid', 'admin_grant')),
  status text not null default 'active' check (status in ('pending_verification', 'pending_payment', 'active', 'completed', 'cancelled')),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  enrolled_at timestamptz not null default now(),
  completed_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, course_id)
);

alter table public.refugee_verifications enable row level security;
alter table public.course_enrollments enable row level security;

drop policy if exists "refugee verifications owner admin read" on public.refugee_verifications;
create policy "refugee verifications owner admin read" on public.refugee_verifications
for select using (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "refugee verifications owner insert" on public.refugee_verifications;
create policy "refugee verifications owner insert" on public.refugee_verifications
for insert with check (user_id = auth.uid());

drop policy if exists "refugee verifications owner admin update" on public.refugee_verifications;
create policy "refugee verifications owner admin update" on public.refugee_verifications
for update using (user_id = auth.uid() or public.current_user_role() = 'admin')
with check (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "course enrollments owner admin read" on public.course_enrollments;
create policy "course enrollments owner admin read" on public.course_enrollments
for select using (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "course enrollments owner insert" on public.course_enrollments;
create policy "course enrollments owner insert" on public.course_enrollments
for insert with check (user_id = auth.uid());

drop policy if exists "course enrollments owner admin update" on public.course_enrollments;
create policy "course enrollments owner admin update" on public.course_enrollments
for update using (user_id = auth.uid() or public.current_user_role() = 'admin')
with check (user_id = auth.uid() or public.current_user_role() = 'admin');

create or replace function public.sync_refugee_approval_course_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_course_id text;
  requested_course_title text;
begin
  if new.status <> 'approved' then
    return new;
  end if;

  requested_course_id := nullif(new.data->>'courseId', '');
  if requested_course_id is null then
    return new;
  end if;

  requested_course_title := nullif(new.data->>'courseTitle', '');

  insert into public.course_enrollments (
    id,
    user_id,
    course_id,
    access_type,
    status,
    progress,
    enrolled_at,
    data
  )
  values (
    gen_random_uuid()::text,
    new.user_id,
    requested_course_id,
    'free_refugee',
    'active',
    0,
    now(),
    jsonb_build_object(
      'courseTitle', requested_course_title,
      'verificationId', new.id,
      'activatedBy', new.reviewed_by,
      'activatedAt', now()
    )
  )
  on conflict (user_id, course_id) do update
  set
    access_type = 'free_refugee',
    status = case
      when public.course_enrollments.status = 'completed' then 'completed'
      else 'active'
    end,
    data = coalesce(public.course_enrollments.data, '{}'::jsonb)
      || jsonb_build_object(
        'courseTitle', coalesce(requested_course_title, public.course_enrollments.data->>'courseTitle'),
        'verificationId', new.id,
        'activatedBy', new.reviewed_by,
        'activatedAt', now()
      );

  return new;
end;
$$;

drop trigger if exists refugee_verification_approval_enrollment_sync on public.refugee_verifications;
create trigger refugee_verification_approval_enrollment_sync
after insert or update of status on public.refugee_verifications
for each row
when (new.status = 'approved')
execute function public.sync_refugee_approval_course_enrollment();
