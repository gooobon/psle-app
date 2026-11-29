# Genius Project / ClewQuest (psle-app) — Master Handoff / Status

Last updated: 2026-11-29 (docs refresh against `main` at `3428e8d`, 28 Nov 2026 17:57 SGT).
This is the human-readable **status** doc. **Rules and conventions live in `CLAUDE.md`** — read it first. Older sub-handoffs are partly in Korean.

---

## 0. One-line status
P3 English and P3 Chinese practice, parent accounts, and ClewQuest Phase 1 are implemented on **Next.js + Supabase**, deployed on Vercel. Public site: **https://www.clewquest.com**. The logged-out first screen is the **labyrinth landing** (`NewLanding` in `src/components/clewquest/AuthScreens.js`) when `NEXT_PUBLIC_NEW_LANDING_ENABLED` is `"true"` at build time; that code reached `main` in #151 / #153 (`3428e8d`, 28 Nov 2026). Feature work is gated by `NEXT_PUBLIC_*` flags that **default OFF** in code. Math and Science remain "Coming Soon".

**This repo does not record which flags are on in production.** `NEXT_PUBLIC_*` values are baked in at `next build` and live only in Vercel env. Operational note (not verifiable from git): after #153 on 28 Nov 2026 the production deploy was built with the new-landing flag on, so visitors to www.clewquest.com should see the labyrinth screen. Confirm if you change Vercel env.

The earlier line "all data is still browser localStorage; there is no server" is **out of date**.

## 1. What the app is
Singapore PSLE practice app (ClewQuest branding). Goal: raise real exam scores through repeated practice, wrong-answer review and parent visibility. Stack: Next.js 16.2.9 / React 19.2 / Tailwind 4 / Supabase, on Vercel. Fallback origin in code (when `APP_BASE_URL` is unset): `https://psle-app-vwx3.vercel.app`.

Live academic content: P3 English and P3 Chinese (Higher Chinese), via `LIVE_CONTENT` and ClewQuest island config (`english` / `chinese` open; `math` / `science` `coming_soon`). Roles: student, parent, admin.

Student path (ClewQuest + `SERVER_AUTH` on): landing → Student or Parent (or Sign up) → picture or password login → island home / Today hub → practice, review, character/thread. Parents use the parent dashboard (mistakes, homework, rewards, exams, learning views — each behind its own flag). With the ClewQuest flag off, password-login students still need a way to reach the Today hub (see `docs/design/clewquest-phase1-spec.md` and `ClaudeApp.js`).

The learning engine (tickets, adaptive scheduler, KPI, review rounds, vocab gates, anti-guess) is built and wired into both subjects; details and numbers are in `CLAUDE.md` §6.

## 2. Feature flags
All `NEXT_PUBLIC_*` flags are on only when the env value is the string `"true"`. They are inlined at build time, so toggling one requires a new deploy. Canonical code: `src/lib/supabase/config.js`, `src/lib/clewquest/config.js`, `src/components/clewquest/AuthScreens.js`, `src/app/ClaudeApp.js`. Full table and dependencies: `CLAUDE.md` §3.

Short list (all default off unless set `"true"`):

| Flag | Needs | What it turns on |
|---|---|---|
| `NEXT_PUBLIC_SERVER_AUTH` | Supabase URL + anon key (and server role on the server) | Server accounts, APIs under `src/app/api/*` |
| `NEXT_PUBLIC_WRONG_ANSWERS_SYNC_ENABLED` | `SERVER_AUTH` | Wrong-answer sync to Supabase |
| `NEXT_PUBLIC_PARENT_HOMEWORK_ENABLED` | `SERVER_AUTH` | Parent homework from mistakes |
| `NEXT_PUBLIC_REWARDS_ENABLED` | `SERVER_AUTH` | Stickers, weekly review, credits, payouts. Cash-out min/limit are settings, not a separate flag; they fail soft until `20261209000000_rewards_cashout_settings.sql` is applied (`cashoutReady` on the parent rewards API). |
| `NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED` | `SERVER_AUTH` + learning-trials SQL | Parent/student learning dashboard |
| `NEXT_PUBLIC_ANSWER_TIMING_ENABLED` | `SERVER_AUTH` + learning dashboard | Per-answer timing and practice session log |
| `NEXT_PUBLIC_MOCK_EXAMS_ENABLED` | `SERVER_AUTH` + exam-attempts SQL | Mock exams from past papers |
| `NEXT_PUBLIC_CHINESE_MOCK_ENABLED` | `SERVER_AUTH` + mock exams | Chinese mocks; only papers in `src/data/papers/zh_marks.json` |
| `NEXT_PUBLIC_PARENT_DETAIL_ENABLED` | `SERVER_AUTH` | Parent answer detail / cause tags / weak spots |
| `NEXT_PUBLIC_CLEWQUEST_ENABLED` | `SERVER_AUTH` | Islands, character, thread, picture login |
| `NEXT_PUBLIC_NEW_LANDING_ENABLED` | — | Labyrinth first screen vs four-islands `LegacyLanding` |
| `NEXT_PUBLIC_SHOW_DEMO` | — | Extra demo-user seeding only |
| `NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED` | — | Google OAuth; code says it is not configured yet |

Server-only switches `WHATSAPP_ENABLED` and `EMAIL_ALERTS_ENABLED` also default off. `vercel.json` registers crons for `/api/cron/weekly-report` and `/api/cron/event-alerts`. `.env.example` does not list every flag; do not treat it as complete.

## 3. Landing (logged-out first screen)
Implemented in `PreLoginLanding` → `NewLanding` or `LegacyLanding` (`src/components/clewquest/AuthScreens.js`).

- **New (labyrinth, variant E):** navy maze SVG, coral/red thread to a graduation cap, "CLEWQUEST" / "The clew that guides you through", "Who is using ClewQuest today?", Student and Parent cards (CSS stitch borders), Sign up. Short-viewport CSS shrinks the hero so Sign up stays on screen (`#153`). English only, no emoji, no sample-question button.
- **Legacy:** four-islands art under `public/clewquest/landing/`, "Untangle PSLE. Master the Maze.", Log in and Sign up.

Commits: #151 `7ea557fa43` (27 Nov 2026 22:20 SGT) introduced the flagged labyrinth screen; #153 `3428e8d` (28 Nov 2026 17:57 SGT, current `main`) fixed stitch borders and small-phone layout.

## 4. Supabase migrations
Migrations are additive SQL in `supabase/migrations/`, applied **by hand** (not by CI). Several files say they are safe to re-run and that the feature flag must stay off until the SQL is applied. **Which of these are already applied in production is not recorded in this repo** — confirm in the Supabase SQL editor / migration history before assuming a column exists. App code often fails soft if a column is missing.

Files on `main` (filenames are dated; they landed in git from 18 Nov 2026 onwards):

| File | What it adds (from the file header) |
|---|---|
| `20261118000000_init.sql` | Accounts, parent–child links, localStorage import |
| `20261119000000_daily_activity_and_guardians.sql` | Daily activity, many-to-many guardians, alert channels |
| `20261120000000_alert_log_and_guardian_invites.sql` | Alert idempotency log, guardian invites |
| `20261121000000_email_alert_default_on.sql` | Email alerts default on for confirmed parents |
| `20261122000000_wrong_answers.sql` | Wrong-answer records on the server |
| `20261123000000_parent_homework.sql` | Parent homework from mistakes |
| `20261124000000_rewards.sql` | Weekly review, stickers, credit ledger |
| `20261125000000_reward_tiers_and_homework_count.sql` | Reward tiers + homework count (extends earlier rewards SQL; those files were not edited) |
| `20261126000000_pending_credits_shared_settings.sql` | Pending credits, shared child settings |
| `20261127000000_learning_trials.sql` | Learning-dashboard trials table |
| `20261128000000_learning_trials_server_only.sql` | Server-only trials (anti-forgery) |
| `20261129000000_exam_attempts.sql` | Mock exam attempts |
| `20261130000000_paper_rewards.sql` | Saturday past-paper rewards |
| `20261201000000_event_alerts.sql` | Real-time parent event alerts |
| `20261202000000_parent_marks_into_score.sql` | Parent marks count toward the paper score |
| `20261203000000_clewquest_phase1.sql` | ClewQuest Phase 1 tables |
| `20261204000000_clewquest_link_codes.sql` | One-time parent link codes for picture-code children |
| `20261205000000_login_id_case_and_names.sql` | Case-preserving login IDs; first/last name columns |
| `20261206000000_parent_consent_and_child_details.sql` | Parent consent and child details (app works if not applied yet) |
| `20261207000000_item_first_try_stats.sql` | "Level of questions solved" functions |
| `20261208000000_answer_timing.sql` | Answer timing + practice sessions |
| `20261209000000_rewards_cashout_settings.sql` | Cash-out min/limit / credits-per-SGD columns |
| `20261210000000_parent_detail.sql` | Parent wrong-answer detail table |
| `20261211000000_exam_parent_partial_marks.sql` | Partial parent marks on open-ended mock items (`parent_marks`) |

New SQL: additive only. Do not drop tables or columns or delete student data. Tests must never target the production Supabase project (`tests/e2e/guard.js`).

## 5. Content state
**English WA1** — source `20260622_WA1_complete.json`; 60 sets x 33 items; `retry_hint` on every item. Independent verifier: re-run `python3 verify_all_sets.py`. Section layout per set: A Vocab MCQ 5, B Grammar MCQ 8, C Grammar Cloze 8, D Vocab Cloze 5, E Editing 5, F Synthesis 2 (G Comprehension not hinted). Judgment calls awaiting owner review: `DECISIONS_FOR_REVIEW.md`.

**Chinese WA1** — source `wa1_zh_complete.json`, 60/60 sets, 3-layer Chinese explanations. Re-run `node zh_wa1_selftest.js`. Per `ZH_WA1_HANDOFF_v10.md`, ZS13–ZS60 explanations passed machine validation only; **a human quality spot-audit is still outstanding**. Do not re-run set expansion (finished).

**Past papers** — `src/data/p3/{english,chinese}/papers/` (WA1/WA2/WA3/EOY folders, `index.ts` bridges via `src/lib/p3PaperBridge.js`). Chinese mocks use `src/data/papers/zh_marks.json` and stay hidden unless `NEXT_PUBLIC_CHINESE_MOCK_ENABLED` is on. **TODO** document coverage per paper/school.

## 6. Pipelines (quick form; full table in `CLAUDE.md` §4)
- English: `20260622_WA1_complete.json` -> `node build_wa1_practice.js` -> `src/data/p3/english/wa1_practice.ts`. Hints: `en_patch_SXX.json` -> `python3 en_hints_merge.py <patch> [--dry]` -> rebuild -> `python3 verify_all_sets.py`.
- Chinese: `wa1_zh_complete.json` -> `python3 emit_ts.py` -> `wa1_practice.ts`, `wa1_drill.ts`, `wa1_bank.json`. Partial fixes: `merge_patch.py` / edit JSON directly, then `emit_ts.py`.
- Never hand-edit generated outputs.

## 7. Known gaps / risks
- Client `SEED_USERS` demo accounts are still merged into `genius_users_v2` localStorage (`src/app/appStore.js`). Do not add more hardcoded credentials or print passwords. The old "Try Demo Account" box is gone; `NEXT_PUBLIC_SHOW_DEMO` only controls extra seeding in `ClaudeApp.js`.
- `genius_*` localStorage is still used for progress and review stores even with server auth. Never wipe it on load.
- Google login flag exists but is off; code says OAuth is not configured.
- `.env.example` is incomplete vs the flag table in `CLAUDE.md`.
- Public domain `www.clewquest.com` is not referenced in the repo; code fallback remains `psle-app-vwx3.vercel.app`.
- `src/app/api/generate/route.js` is gated by a model allow-list and optional `GENERATE_ROUTE_TOKEN` — **TODO** confirm the token is set in Vercel. Never put the value in git or this file.
- No lint script in `package.json`. Verification = `prebuild` + `npm run build` + `npm run selftest` + validators + Playwright on a **non-production** database.
- `zh_remediation_selftest.js` is stale (its target `src/lib/zhRemediation.js` doesn't exist).
- `src/lib/step2_lib_reviewRounds.js` and `src/components/step2_component_ReviewRounds.js` appear to be leftover copies. **TODO** confirm unused.
- Root `wa1_practice.ts` is a deprecated stub.
- Rule: Editing wrong-word first occurrence = underline position; new data must respect it (see `EN_WA1_HANDOFF_v1.md`).
- ClewQuest shop is browse-only; stages 6–8 are not reachable in Phase 1.

## 8. Open design / product follow-ups (from the repo, not a full backlog)
- Taxonomy v1 is a **draft** in `docs/taxonomy.md` (`src/data/taxonomy/taxonomy.json`). It is not wired into the student UI. Owner approval is still required before the wrong-answer notebook uses the ids.
- Mock exams, Chinese mocks, answer timing, parent detail and cash-out settings are implemented behind default-off flags; turning them on in an environment needs the matching SQL and a rebuild.
- Exam calendar / later ClewQuest stages: data hooks exist in `src/lib/clewquest/config.js`, not a live Phase 1 feature.
- Final explanation / answer QA across all content, and the outstanding Chinese explanation spot-audit, remain.

## 9. Root scripts (do not move; pipelines depend on paths)
**Build / emit (generators)**
`build_wa1_practice.js` (EN), `emit_ts.py` (ZH), `build_wa1_practice_zh.js` (ZH convert/validate/emit), `generate_wa1_zh.js` (ZH API generator, needs key), `build_seed_all.js`, `build_zh_dict.py`, `build_duoyinzi.js`, `write_engine.js`, `translate_korean.js`; subfolder tools: `tools/bank/build_zh_bank.py`, `tools/gen/*`, `tools/vocab/*`.

**Validate / audit**
`verify_all_sets.py`, `audit_hints.py`, `zh_wa1_validate.js`, `zh_wa1_selftest.js`, `zh_remediation_selftest.js` (stale), `validate_duoyinzi.js`, `check_editing_sentences.py`, `pinyin_audit.py`, `tools/gen/validate_sets.js`, plus `npm run selftest` (`tools/*_selftest.mjs`, `tools/no_korean_selftest.mjs`, `tools/no_emoji_selftest.mjs`).

**Merge patches / author**
`en_hints_merge.py`, `merge_patch.py`, `merge_expl.py`, `author_harness.py`, `split_expl_layers.py`, `backbone.py`, `worklist.py`, `zs01_author.py`, `zs01_finish.py`, `zs01_pilot_v2.py`.

**Inspect / dump**
`dump_set.py`, `dump_expl.py`, `list_unmatched.py`.

**One-off fixes (history; set-specific `fix_*.py`)**
`fix_s01_s03_s06.py` … `fix_s56_s60.py`, `fix_s02_cloze.py`, `fix_cloze_defects.py`, `fix_mcq_blanks.py`, `fix_pp_manual*.py`, `fix_solution_noise.py`, `fix_zs37_38_skill.py`, `fix_zs51_cloze5.py`, `rewrite_past_perfect.py`, `drop_drill_items.py`, others (`fix_speakbtn.py`, `fix_step7_tdz.py`, `fix_gen_*.py`, `fix_nanhua_q21.py`, `fix_tn3_q23.py`, `fix_acsp_g44.py`, `fix_craft_subject.py`, `fix_p16_editing_sentence.py`). Not part of routine workflow.

**Data (sources, inputs, backups)**
Source of truth: `20260622_WA1_complete.json`, `wa1_zh_complete.json`. Seeds: `seed_*.json`, `seed_zh_all.json`. Patches: `en_patch_S01..S60.json`, `wa1_patches/`, `wa1_expl/`. Chinese dict/segments: `zh_dict.json`, `zh_segments.json`, `zh_stoplist.json`, `zh_overrides.json`, `wa1_zh_dict/`. Other: `wa1_zh_drill.json`, `wa1_zh_pilot_en.json`, `comp60_*.json`, `rewrite_pp_*`, `*_backup.json`, `*.pp_backup.json`, `outputs_bak_*.json`, `zh_wa1_ocr_pages.json`, `duoyinzi_cursor.json`. Schemas: `types.ts`, `zh_wa1_schema.ts`. Review mockups: `*_popup.html`.

## 10. Document map
See `CLAUDE.md` §10. Start with that rulebook, then this file for "what is true on main today".
