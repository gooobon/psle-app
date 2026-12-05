-- Security advisor clean-up (owner approval 4 Dec 2026). PRIVILEGES ONLY: no table, data or function-body change. Safe to re-run.
-- Applied by hand to Preview (dyhaigaoyathoadodoqj) and then Production (zehnulwvysvnsshunxzr) on 4 Dec 2026.
--
-- 1) is_parent_of(uuid): SECURITY DEFINER helper used by the RLS policies of ~24 tables (profiles, daily_activity, wrong_answers, ...).
--    Signed-in users MUST keep EXECUTE or every policy that calls it fails. anon has no SELECT on any of those tables, and for anon
--    auth.uid() is null so it can only ever return false; drop the PUBLIC/anon grant so /rest/v1/rpc/is_parent_of is closed to anon.
revoke execute on function public.is_parent_of(uuid) from public, anon;
grant execute on function public.is_parent_of(uuid) to authenticated, service_role;

-- 2) rls_auto_enable(): event-trigger function (exists on Production only, created outside repo migrations). Nobody should call it
--    over the REST API. Event triggers fire as the owner regardless of EXECUTE, so revoking client roles does not change it.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

-- 3) record_activity / item_first_try_stats / skill_first_try_stats: called with the student's / parent's own session
--    (src/app/api/activity/route.js, src/lib/learningServer.js), so authenticated keeps EXECUTE (record_activity checks
--    auth.uid() + role=student itself; the stats return aggregate counts only, no student ids). Only make sure anon/PUBLIC
--    cannot call them, and give service_role EXECUTE for a future server-side switch.
revoke execute on function public.record_activity(text,text,int,int,int) from public, anon;
revoke execute on function public.item_first_try_stats(text, text[]) from public, anon;
revoke execute on function public.skill_first_try_stats(text, text[]) from public, anon;
grant execute on function public.record_activity(text,text,int,int,int) to authenticated, service_role;
grant execute on function public.item_first_try_stats(text, text[]) to authenticated, service_role;
grant execute on function public.skill_first_try_stats(text, text[]) to authenticated, service_role;
