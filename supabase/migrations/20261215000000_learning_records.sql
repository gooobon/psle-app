-- Genius Project: learning records (issue #177). ADDITIVE ONLY. Safe to re-run.
-- Apply by hand in the Supabase SQL editor (preview project first). NOT applied to production by the PR.
-- The app works without this file: the attempts route answers ok / skipped and every existing flow is unchanged.
-- No existing learning_trials / wrong_answers row is changed; old attempts cannot be reconstructed, so there is no backfill.

-- 1) Append-only attempt log: one row per graded attempt per question, numbered across modes and sessions.
create table if not exists public.question_attempts (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.profiles(id) on delete cascade,
  subject          text not null,
  grade            text,
  item_id          text not null,
  set_key          text,                       -- set / paper id the item was served from
  mode             text not null,              -- exam / mock / drill / homework / review
  attempt_index    int  not null,              -- 1, 2, 3 ... per student + subject + item
  is_first_attempt boolean not null,           -- true only when attempt_index = 1 (the first time the question was answered)
  attempt_kind     text not null,              -- first / in_session_retry / later_retry
  correct          boolean not null,           -- graded by the server from the bank
  elapsed_ms       integer,                    -- null when unknown, negative, non-finite or over 1 hour
  timing_source    text,                       -- item (measured per question) / page_share (page time divided by results)
  rapid_click      boolean not null default false,
  session_id       uuid,                       -- practice_sessions.id (no FK: the session row is written separately and may be missing)
  session_key      text,
  session_num      int,
  answer_text      text,
  attempted_at     timestamptz not null default now(),
  idem_key         text not null,
  created_at       timestamptz not null default now(),
  constraint question_attempts_mode_chk check (mode in ('exam','mock','drill','homework','review')),
  constraint question_attempts_kind_chk check (attempt_kind in ('first','in_session_retry','later_retry')),
  constraint question_attempts_timing_chk check (timing_source is null or timing_source in ('item','page_share'))
);
create unique index if not exists question_attempts_idem_uq on public.question_attempts(student_id, idem_key);
create index if not exists question_attempts_item_idx on public.question_attempts(student_id, subject, item_id, attempt_index);
create index if not exists question_attempts_time_idx on public.question_attempts(student_id, attempted_at desc);

alter table public.question_attempts enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'question_attempts' and policyname = 'question_attempts_select') then
    create policy question_attempts_select on public.question_attempts for select
      using (student_id = auth.uid() or public.is_parent_of(student_id));
  end if;
end $$;
-- Writes only through the service role (POST /api/learning/attempts). No client insert / update / delete.
revoke insert, update, delete, truncate on public.question_attempts from anon, authenticated;

-- 2) How a wrong answer was resolved (nullable): same_question (later-session correct attempt) / similar (Try 3 similar).
alter table public.wrong_answers add column if not exists resolved_by text;
