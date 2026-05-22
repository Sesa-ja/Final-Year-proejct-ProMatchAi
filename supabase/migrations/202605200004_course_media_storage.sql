alter table public.courses
  add column if not exists creator_id uuid references public.profiles(id) on delete set null;

create table if not exists public.course_enrollments (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  access_type text not null default 'paid',
  status text not null default 'active',
  progress integer not null default 0,
  enrolled_at timestamptz not null default now(),
  completed_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, course_id)
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'course-media',
  'course-media',
  false,
  524288000,
  array[
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime',
    'video/x-m4v',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "course media admin employer upload" on storage.objects;
create policy "course media admin employer upload" on storage.objects
for insert
with check (
  bucket_id = 'course-media'
  and (public.current_user_role() in ('admin', 'employer'))
  and split_part(name, '/', 1) = 'courses'
);

drop policy if exists "course media admin employer update" on storage.objects;
create policy "course media admin employer update" on storage.objects
for update
using (
  bucket_id = 'course-media'
  and (
    public.current_user_role() = 'admin'
    or exists (
      select 1
      from public.courses
      where courses.id = split_part(storage.objects.name, '/', 2)
        and courses.creator_id = auth.uid()
    )
  )
)
with check (
  bucket_id = 'course-media'
  and (
    public.current_user_role() = 'admin'
    or exists (
      select 1
      from public.courses
      where courses.id = split_part(storage.objects.name, '/', 2)
        and courses.creator_id = auth.uid()
    )
  )
);

drop policy if exists "course media admin employer delete" on storage.objects;
create policy "course media admin employer delete" on storage.objects
for delete
using (
  bucket_id = 'course-media'
  and (
    public.current_user_role() = 'admin'
    or exists (
      select 1
      from public.courses
      where courses.id = split_part(storage.objects.name, '/', 2)
        and courses.creator_id = auth.uid()
    )
  )
);

drop policy if exists "course media enrolled learner read" on storage.objects;
create policy "course media enrolled learner read" on storage.objects
for select
using (
  bucket_id = 'course-media'
  and (
    public.current_user_role() in ('admin', 'employer')
    or exists (
      select 1
      from public.courses
      where courses.id = split_part(storage.objects.name, '/', 2)
        and courses.creator_id = auth.uid()
    )
    or exists (
      select 1
      from public.course_enrollments
      where course_enrollments.course_id = split_part(storage.objects.name, '/', 2)
        and course_enrollments.user_id = auth.uid()
        and course_enrollments.status in ('active', 'completed')
    )
  )
);
