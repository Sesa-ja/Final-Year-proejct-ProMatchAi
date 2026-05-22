alter table public.courses
  add column if not exists creator_id uuid references public.profiles(id) on delete set null,
  add column if not exists category text not null default 'General',
  add column if not exists level text not null default 'beginner',
  add column if not exists thumbnail_url text,
  add column if not exists instructor jsonb not null default '{}'::jsonb,
  add column if not exists prerequisites text[] not null default '{}',
  add column if not exists learning_objectives text[] not null default '{}',
  add column if not exists modules jsonb not null default '[]'::jsonb,
  add column if not exists pricing jsonb not null default '{"isFreeForRefugees":true,"price":0,"currency":"USD"}'::jsonb,
  add column if not exists discussion_enabled boolean not null default true,
  add column if not exists certificate_enabled boolean not null default true;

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

create table if not exists public.course_payments (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id text references public.courses(id) on delete set null,
  enrollment_id text references public.course_enrollments(id) on delete set null,
  amount numeric(10,2) not null default 0,
  currency text not null default 'USD',
  discount_amount numeric(10,2) not null default 0,
  promotion_code text,
  provider text not null default 'demo_gateway',
  provider_reference text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  receipt_number text,
  invoice_url text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.course_comments (
  id text primary key default gen_random_uuid()::text,
  course_id text not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id text references public.course_comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) > 0),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists refugee_verifications_set_updated_at on public.refugee_verifications;
create trigger refugee_verifications_set_updated_at before update on public.refugee_verifications
for each row execute function public.set_updated_at();

drop trigger if exists course_enrollments_set_updated_at on public.course_enrollments;
create trigger course_enrollments_set_updated_at before update on public.course_enrollments
for each row execute function public.set_updated_at();

drop trigger if exists course_payments_set_updated_at on public.course_payments;
create trigger course_payments_set_updated_at before update on public.course_payments
for each row execute function public.set_updated_at();

drop trigger if exists course_comments_set_updated_at on public.course_comments;
create trigger course_comments_set_updated_at before update on public.course_comments
for each row execute function public.set_updated_at();

alter table public.refugee_verifications enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.course_payments enable row level security;
alter table public.course_comments enable row level security;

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

drop policy if exists "course payments owner admin read" on public.course_payments;
create policy "course payments owner admin read" on public.course_payments
for select using (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "course payments owner insert" on public.course_payments;
create policy "course payments owner insert" on public.course_payments
for insert with check (user_id = auth.uid());

drop policy if exists "course comments course members read" on public.course_comments;
create policy "course comments course members read" on public.course_comments
for select using (
  public.current_user_role() = 'admin'
  or exists (
    select 1 from public.course_enrollments
    where course_enrollments.course_id = course_comments.course_id
      and course_enrollments.user_id = auth.uid()
      and course_enrollments.status in ('active', 'completed')
  )
);

drop policy if exists "course comments enrolled insert" on public.course_comments;
create policy "course comments enrolled insert" on public.course_comments
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.course_enrollments
    where course_enrollments.course_id = course_comments.course_id
      and course_enrollments.user_id = auth.uid()
      and course_enrollments.status in ('active', 'completed')
  )
);

drop policy if exists "courses public read active" on public.courses;
create policy "courses public read active" on public.courses
for select using (
  status = 'active'
  or creator_id = auth.uid()
  or public.current_user_role() = 'admin'
);

drop policy if exists "courses admin write" on public.courses;
drop policy if exists "courses admin employer write" on public.courses;
create policy "courses admin employer write" on public.courses
for all using (
  public.current_user_role() = 'admin'
  or creator_id = auth.uid()
)
with check (
  public.current_user_role() = 'admin'
  or creator_id = auth.uid()
);
