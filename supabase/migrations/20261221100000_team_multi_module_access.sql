-- Team members can now have more than one module (e.g. payroll + VAT).
-- `module_accesses` is the source of truth; `module_access` stays as the primary
-- value (first module, or 'full') so older reads keep working.

alter table public.practice_members
  add column if not exists module_accesses text[];

alter table public.practice_team_invites
  add column if not exists module_accesses text[];

-- Backfill from the single-value column.
update public.practice_members
   set module_accesses = array[module_access]
 where module_accesses is null;

update public.practice_team_invites
   set module_accesses = array[module_access]
 where module_accesses is null;

alter table public.practice_members
  alter column module_accesses set not null,
  alter column module_accesses set default array['full']::text[];

alter table public.practice_team_invites
  alter column module_accesses set not null,
  alter column module_accesses set default array['payroll']::text[];

alter table public.practice_members
  drop constraint if exists practice_members_module_accesses_check;
alter table public.practice_members
  add constraint practice_members_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices', 'self_assessment'
    ]::text[]
    -- 'full' is exclusive: it cannot be combined with other modules.
    and (not ('full' = any(module_accesses)) or cardinality(module_accesses) = 1)
  );

alter table public.practice_team_invites
  drop constraint if exists practice_team_invites_module_accesses_check;
alter table public.practice_team_invites
  add constraint practice_team_invites_module_accesses_check
  check (
    cardinality(module_accesses) >= 1
    and module_accesses <@ array[
      'full', 'payroll', 'vat', 'corporation_tax', 'invoices', 'self_assessment'
    ]::text[]
    and (not ('full' = any(module_accesses)) or cardinality(module_accesses) = 1)
  );
