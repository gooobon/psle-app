-- Genius Project: abandoned practice sessions (issue #182). ADDITIVE ONLY. Safe to re-run.
-- Apply by hand in the Supabase SQL editor (preview project only until the owner says to merge). NOT applied to production by the PR.
-- The app works without this file: the sessions route falls back to the old behaviour and the parent view uses started_at.
alter table public.practice_sessions add column if not exists last_seen_at timestamptz;
