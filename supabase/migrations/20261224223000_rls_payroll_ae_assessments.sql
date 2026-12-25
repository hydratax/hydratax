-- Enable Row Level Security on payroll_ae_assessments (auto-enrolment records)
-- so employee pension assessment data is strictly isolated per practice.

alter table public.payroll_ae_assessments enable row level security;

drop policy if exists "payroll_ae_assessments_practice_select" on public.payroll_ae_assessments;
create policy "payroll_ae_assessments_practice_select"
  on public.payroll_ae_assessments for select
  to authenticated
  using (
    exists (
      select 1
      from public.clients c
      where c.id = payroll_ae_assessments.client_id
        and public.is_practice_member(c.practice_id)
    )
  );

drop policy if exists "payroll_ae_assessments_practice_insert" on public.payroll_ae_assessments;
create policy "payroll_ae_assessments_practice_insert"
  on public.payroll_ae_assessments for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.clients c
      where c.id = payroll_ae_assessments.client_id
        and public.has_practice_role(c.practice_id, array['owner', 'admin', 'practitioner']::text[])
    )
  );

drop policy if exists "payroll_ae_assessments_practice_update" on public.payroll_ae_assessments;
create policy "payroll_ae_assessments_practice_update"
  on public.payroll_ae_assessments for update
  to authenticated
  using (
    exists (
      select 1
      from public.clients c
      where c.id = payroll_ae_assessments.client_id
        and public.has_practice_role(c.practice_id, array['owner', 'admin', 'practitioner']::text[])
    )
  )
  with check (
    exists (
      select 1
      from public.clients c
      where c.id = payroll_ae_assessments.client_id
        and public.has_practice_role(c.practice_id, array['owner', 'admin', 'practitioner']::text[])
    )
  );

drop policy if exists "payroll_ae_assessments_practice_delete" on public.payroll_ae_assessments;
create policy "payroll_ae_assessments_practice_delete"
  on public.payroll_ae_assessments for delete
  to authenticated
  using (
    exists (
      select 1
      from public.clients c
      where c.id = payroll_ae_assessments.client_id
        and public.has_practice_role(c.practice_id, array['owner', 'admin', 'practitioner']::text[])
    )
  );
