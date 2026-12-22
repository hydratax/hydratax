-- 1. Add 'admin' module access (Tasks & internal team chat only).
alter table public.practice_members
  drop constraint if exists practice_members_module_access_check;
alter table public.practice_members
  add constraint practice_members_module_access_check
  check (
    module_access in (
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices', 'self_assessment', 'admin'
    )
  );

alter table public.practice_members
  drop constraint if exists practice_members_module_accesses_check;
alter table public.practice_members
  add constraint practice_members_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices', 'self_assessment', 'admin'
    ]::text[]
    and (not ('full' = any(module_accesses)) or cardinality(module_accesses) = 1)
  );

alter table public.practice_team_invites
  drop constraint if exists practice_team_invites_module_accesses_check;
alter table public.practice_team_invites
  add constraint practice_team_invites_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices', 'self_assessment', 'admin'
    ]::text[]
    and (not ('full' = any(module_accesses)) or cardinality(module_accesses) = 1)
  );

-- 2. Multi-assignee tasks (keep assignee_user_id for backwards compatibility).
alter table public.practice_tasks
  add column if not exists assignee_user_ids uuid[] not null default '{}'::uuid[];

update public.practice_tasks
   set assignee_user_ids = array[assignee_user_id]
 where assignee_user_id is not null
   and cardinality(assignee_user_ids) = 0;

create index if not exists practice_tasks_assignee_ids_gin_idx
  on public.practice_tasks using gin (assignee_user_ids);

-- 3. WhatsApp-style unread notifications for task assignments & progress comments.
create table if not exists public.practice_task_notifications (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references public.practices (id) on delete cascade,
  task_id uuid not null references public.practice_tasks (id) on delete cascade,
  recipient_user_id uuid not null references auth.users (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('assigned', 'comment')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists practice_task_notifications_unread_idx
  on public.practice_task_notifications (practice_id, recipient_user_id, created_at desc)
  where read_at is null;

alter table public.practice_task_notifications enable row level security;

drop policy if exists "practice_task_notifications_select_own" on public.practice_task_notifications;
create policy "practice_task_notifications_select_own"
  on public.practice_task_notifications for select
  using (recipient_user_id = auth.uid());

drop policy if exists "practice_task_notifications_update_own" on public.practice_task_notifications;
create policy "practice_task_notifications_update_own"
  on public.practice_task_notifications for update
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

drop policy if exists "practice_task_notifications_insert_member" on public.practice_task_notifications;
create policy "practice_task_notifications_insert_member"
  on public.practice_task_notifications for insert
  with check (
    exists (
      select 1 from public.practice_members m
      where m.practice_id = practice_task_notifications.practice_id
        and m.user_id = auth.uid()
    )
  );

-- 4. Internal practice chat (1-to-1 DMs + team-wide channel + file attachments).
create table if not exists public.practice_chat_messages (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references public.practices (id) on delete cascade,
  sender_user_id uuid not null references auth.users (id) on delete cascade,
  -- NULL = practice-wide team channel; non-NULL = 1-to-1 DM to that teammate.
  recipient_user_id uuid references auth.users (id) on delete cascade,
  body text not null default '',
  filename text,
  content_type text,
  storage_key text,
  byte_size integer,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists practice_chat_messages_practice_idx
  on public.practice_chat_messages (practice_id, created_at asc);

create index if not exists practice_chat_messages_unread_dm_idx
  on public.practice_chat_messages (practice_id, recipient_user_id)
  where recipient_user_id is not null and read_at is null;

alter table public.practice_chat_messages enable row level security;

drop policy if exists "practice_chat_messages_member_select" on public.practice_chat_messages;
create policy "practice_chat_messages_member_select"
  on public.practice_chat_messages for select
  using (
    exists (
      select 1 from public.practice_members m
      where m.practice_id = practice_chat_messages.practice_id
        and m.user_id = auth.uid()
    )
    and (
      recipient_user_id is null
      or recipient_user_id = auth.uid()
      or sender_user_id = auth.uid()
    )
  );

drop policy if exists "practice_chat_messages_member_insert" on public.practice_chat_messages;
create policy "practice_chat_messages_member_insert"
  on public.practice_chat_messages for insert
  with check (
    sender_user_id = auth.uid()
    and exists (
      select 1 from public.practice_members m
      where m.practice_id = practice_chat_messages.practice_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "practice_chat_messages_recipient_read" on public.practice_chat_messages;
create policy "practice_chat_messages_recipient_read"
  on public.practice_chat_messages for update
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());
