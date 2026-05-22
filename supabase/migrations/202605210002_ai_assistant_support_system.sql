create table if not exists public.support_tickets (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  status text not null default 'open' check (status in ('open', 'assigned', 'waiting_on_user', 'resolved', 'closed', 'reopened')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  category text not null default 'general',
  assigned_to uuid references public.profiles(id) on delete set null,
  confidence numeric,
  source text not null default 'manual' check (source in ('manual', 'ai_escalation', 'fallback')),
  last_message_at timestamptz not null default now(),
  closed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id text primary key default gen_random_uuid()::text,
  ticket_id text not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null default 'user' check (sender_role in ('user', 'assistant', 'support', 'admin', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_unanswered_questions (
  id text primary key default gen_random_uuid()::text,
  user_id uuid references public.profiles(id) on delete set null,
  question text not null,
  intent text,
  confidence numeric,
  model text,
  resolved boolean not null default false,
  support_ticket_id text references public.support_tickets(id) on delete set null,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

drop trigger if exists support_tickets_set_updated_at on public.support_tickets;
create trigger support_tickets_set_updated_at before update on public.support_tickets
for each row execute function public.set_updated_at();

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.ai_unanswered_questions enable row level security;

drop policy if exists "support tickets participant admin read" on public.support_tickets;
create policy "support tickets participant admin read" on public.support_tickets
for select using (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.current_user_role() = 'admin'
);

drop policy if exists "support tickets owner insert" on public.support_tickets;
create policy "support tickets owner insert" on public.support_tickets
for insert with check (user_id = auth.uid());

drop policy if exists "support tickets participant admin update" on public.support_tickets;
create policy "support tickets participant admin update" on public.support_tickets
for update using (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.current_user_role() = 'admin'
)
with check (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.current_user_role() = 'admin'
);

drop policy if exists "support messages participant admin read" on public.support_messages;
create policy "support messages participant admin read" on public.support_messages
for select using (
  exists (
    select 1 from public.support_tickets
    where support_tickets.id = support_messages.ticket_id
      and (
        support_tickets.user_id = auth.uid()
        or support_tickets.assigned_to = auth.uid()
        or public.current_user_role() = 'admin'
      )
  )
);

drop policy if exists "support messages participant admin insert" on public.support_messages;
create policy "support messages participant admin insert" on public.support_messages
for insert with check (
  exists (
    select 1 from public.support_tickets
    where support_tickets.id = support_messages.ticket_id
      and (
        support_tickets.user_id = auth.uid()
        or support_tickets.assigned_to = auth.uid()
        or public.current_user_role() = 'admin'
      )
  )
);

drop policy if exists "ai unanswered admin read" on public.ai_unanswered_questions;
create policy "ai unanswered admin read" on public.ai_unanswered_questions
for select using (public.current_user_role() = 'admin' or user_id = auth.uid());

drop policy if exists "ai unanswered owner insert" on public.ai_unanswered_questions;
create policy "ai unanswered owner insert" on public.ai_unanswered_questions
for insert with check (user_id = auth.uid());

drop policy if exists "ai unanswered admin update" on public.ai_unanswered_questions;
create policy "ai unanswered admin update" on public.ai_unanswered_questions
for update using (public.current_user_role() = 'admin')
with check (public.current_user_role() = 'admin');

do $$
begin
  alter publication supabase_realtime add table public.support_tickets;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
