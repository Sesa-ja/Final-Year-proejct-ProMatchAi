alter table public.refugee_verifications
  drop constraint if exists refugee_verifications_status_check;

update public.refugee_verifications
set status = 'submitted'
where status = 'pending';

alter table public.refugee_verifications
  add constraint refugee_verifications_status_check
  check (status in ('submitted', 'under_review', 'additional_info_required', 'approved', 'rejected'));
