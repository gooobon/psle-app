-- Student Friends + mailbox (issue #155, phase 1 backend). NEW, additive, re-runnable. Does not edit older migrations.
-- Friends are added by Friend ID (CQ-XXXX-XXXX), never by login ID. Messages are a mailbox of closed-catalog items only:
-- kind + preset_key (+ small payload). There is NO free-text column and NO delete of messages (soft hide only).
-- Rate limits reuse public.clewquest_login_try / clewquest_login_ok / clewquest_login_fails (scopes 'user', keys friendlookup:, friendmut:).
-- Service role only: RLS on, no policies, all privileges revoked from anon/authenticated.

-- Per-child opt-in. Immediate effect (not versioned like child_setting_versions). Default OFF.
create table if not exists public.student_social_settings (
  child_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  parent_must_approve boolean not null default true,
  allow_short_text boolean not null default false,   -- reserved, unused
  friend_name text,
  friends_consent_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Current Friend ID per child (8-char Crockford-style code, stored without dashes, upper case).
create table if not exists public.student_friend_codes (
  child_id uuid primary key references public.profiles(id) on delete cascade,
  code_norm text not null,
  rotations_day date,
  rotations_today integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_friend_codes_fmt check (code_norm ~ '^[0-9A-HJKMNP-TV-Z]{8}$')
);
create unique index if not exists student_friend_codes_code_uq on public.student_friend_codes(code_norm);

-- One row per pair. Blocks are a status here.
create table if not exists public.student_friendships (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending_student',
  parent_approved_at timestamptz,
  parent_decided_at timestamptz,
  parent_decided_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  removed_at timestamptz,
  blocked_by uuid references public.profiles(id) on delete set null,
  blocked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_friendships_order check (user_low < user_high),
  constraint student_friendships_no_self check (requester_id <> addressee_id),
  constraint student_friendships_members check (requester_id in (user_low, user_high) and addressee_id in (user_low, user_high)),
  constraint student_friendships_status check (status in ('pending_student','pending_parent','accepted','declined','cancelled','expired','removed','blocked')),
  constraint student_friendships_pair_uq unique (user_low, user_high)
);
create index if not exists student_friendships_low_idx on public.student_friendships(user_low, status);
create index if not exists student_friendships_high_idx on public.student_friendships(user_high, status);
create index if not exists student_friendships_requester_day_idx on public.student_friendships(requester_id, created_at);
create index if not exists student_friendships_addressee_idx on public.student_friendships(addressee_id, status);

-- Mailbox messages. Catalog ids only; no body column; rows are never deleted (hidden_* = soft hide per side).
create table if not exists public.student_messages (
  id uuid primary key default gen_random_uuid(),
  friendship_id uuid not null references public.student_friendships(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  preset_key text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  hidden_by_sender_at timestamptz,
  hidden_by_recipient_at timestamptz,
  created_at timestamptz not null default now(),
  constraint student_messages_kind check (kind in ('sticker','phrase','card')),
  constraint student_messages_key check (preset_key ~ '^[a-z0-9_]{1,40}$'),
  constraint student_messages_no_self check (sender_id <> recipient_id)
);
create index if not exists student_messages_thread_idx on public.student_messages(friendship_id, created_at desc);
create index if not exists student_messages_unread_idx on public.student_messages(recipient_id) where read_at is null;
create index if not exists student_messages_sender_day_idx on public.student_messages(sender_id, created_at);

-- Reports about a friend or message. Reviewed by the owner by hand.
create table if not exists public.student_social_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  subject_child_id uuid not null references public.profiles(id) on delete cascade,
  friendship_id uuid references public.student_friendships(id) on delete set null,
  message_id uuid references public.student_messages(id) on delete set null,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint student_social_reports_reason check (reason in ('rude','stranger','other')),
  constraint student_social_reports_status check (status in ('open','reviewed','closed'))
);
create index if not exists student_social_reports_reporter_idx on public.student_social_reports(reporter_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['student_social_settings','student_friend_codes','student_friendships','student_messages','student_social_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
