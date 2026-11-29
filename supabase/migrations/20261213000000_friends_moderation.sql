-- Friends moderation (issue #158). NEW, additive, re-runnable. No DROP, no DELETE, no TRUNCATE; nothing here removes a student or a message.
-- Suspension is a SOFT flag (a timestamp) and is reversible by the admin. Service role only: RLS on, no policies.

-- Report review state (status already allows 'open','reviewed','closed').
alter table public.student_social_reports add column if not exists reviewed_at timestamptz;
alter table public.student_social_reports add column if not exists resolution text;
create index if not exists student_social_reports_status_idx on public.student_social_reports(status, created_at desc);

-- A report freezes the thread (no new messages either way) until the admin decides.
alter table public.student_friendships add column if not exists frozen_at timestamptz;

-- Per-student suspension flags. A row with both columns null means "not suspended" (rows are never deleted; reinstate sets them to null).
create table if not exists public.student_moderation (
  child_id uuid primary key references public.profiles(id) on delete cascade,
  friends_suspended_at timestamptz,
  account_suspended_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Audit log of every admin decision. Append only.
create table if not exists public.student_moderation_audit (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.student_social_reports(id) on delete set null,
  child_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint student_moderation_audit_action check (action in ('dismiss','warn','suspend_friends','suspend_account','reinstate'))
);
create index if not exists student_moderation_audit_child_idx on public.student_moderation_audit(child_id, created_at desc);
create index if not exists student_moderation_audit_report_idx on public.student_moderation_audit(report_id);

-- Catalog notices shown to a student (and readable by the parent later). notice_key is a catalog id; there is no free-text column.
create table if not exists public.student_notices (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.profiles(id) on delete cascade,
  notice_key text not null,
  report_id uuid references public.student_social_reports(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint student_notices_key check (notice_key ~ '^[a-z0-9_]{1,40}$')
);
create index if not exists student_notices_child_idx on public.student_notices(child_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['student_moderation','student_moderation_audit','student_notices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
