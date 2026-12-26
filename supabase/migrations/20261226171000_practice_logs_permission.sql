-- Logs are visible to the practice owner, and to members the owner grants Logs.
-- Full access stays exclusive of filing modules, but Logs may be added beside it.

alter table public.practice_members
  drop constraint if exists practice_members_module_access_check;
alter table public.practice_members
  add constraint practice_members_module_access_check
  check (
    module_access in (
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices',
      'self_assessment', 'performance', 'admin', 'logs'
    )
  );

alter table public.practice_members
  drop constraint if exists practice_members_module_accesses_check;
alter table public.practice_members
  add constraint practice_members_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices',
      'self_assessment', 'performance', 'admin', 'logs'
    ]::text[]
    and (
      not ('full' = any(module_accesses))
      or module_accesses <@ array['full', 'logs']::text[]
    )
  );

alter table public.practice_team_invites
  drop constraint if exists practice_team_invites_module_access_check;
alter table public.practice_team_invites
  add constraint practice_team_invites_module_access_check
  check (
    module_access is null
    or module_access in (
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices',
      'self_assessment', 'performance', 'admin', 'logs'
    )
  );

alter table public.practice_team_invites
  drop constraint if exists practice_team_invites_module_accesses_check;
alter table public.practice_team_invites
  add constraint practice_team_invites_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices',
      'self_assessment', 'performance', 'admin', 'logs'
    ]::text[]
    and (
      not ('full' = any(module_accesses))
      or module_accesses <@ array['full', 'logs']::text[]
    )
  );

drop policy if exists "audit_select_member" on public.audit_events;
create policy "audit_select_member"
  on public.audit_events for select
  to authenticated
  using (
    practice_id is not null
    and exists (
      select 1 from public.practice_members m
      where m.practice_id = audit_events.practice_id
        and m.user_id = auth.uid()
        and (
          m.role = 'owner'
          or 'logs' = any(m.module_accesses)
          or m.module_access = 'logs'
        )
    )
  );
