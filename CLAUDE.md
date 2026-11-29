# CLAUDE.md — Genius Project / ClewQuest (psle-app)

Rules and orientation for Claude Code. Status and current flags live in `HANDOFF_MASTER.md`; this file is the stable rulebook. Facts that cannot be verified from the repo are marked **TODO**.

## 1. Product goal
"Genius Project" / **ClewQuest** is a Singapore PSLE practice web app. Purpose: **raise school WA/EOY and PSLE scores**.
- Kumon-style repeated practice on real past papers and similar items.
- Thorough review of every wrong answer.
- Extra practice on frequently missed and similar-trap types.
- Parent view of weaknesses, plus parent-assigned practice.
- Periodic real past-paper tests.

Judge every change by one test: *does this raise the student's real exam score?*
Live content today: P3 English and P3 Chinese (Higher Chinese, 华文). Math/Science are "Coming Soon" (`src/lib/clewquest/config.js`). Roles: student / parent / admin.

Public production site: **https://www.clewquest.com** (also https://clewquest.com). The Vercel project URL `https://psle-app-vwx3.vercel.app` is still the fallback in code when `APP_BASE_URL` is unset.

## 2. Workflow rules
- **Always work on a branch and open a PR. Never push to `main`.**
- Keep PRs small and single-purpose. Docs-only PRs must not touch code, data or scripts.
- The Claude GitHub Action implements; the repo owner reviews and merges.
- Don't guess. Open the actual file before reporting; if a fact can't be verified, write TODO.
- After any change, verify (see §8) and report honestly what was and wasn't checked.
- Do not mention or reintroduce desktop-session-era workarounds in docs or code.
- **Do not modify `.github/workflows/`** (the Claude Action cannot modify them anyway). The only workflows are `claude.yml` (`@claude` on issues/comments) and `claude-code-review.yml`.
- **Never put secrets, tokens, passwords, API keys, or parent contact details (emails, phone numbers) in the repo, in these docs, or in GitHub issues/PRs/comments.** Env values belong in Vercel / `.env.local` only (see `.env.example` for names, never for values).
- **Tests must never write to the production Supabase project.** Playwright starts by running `tests/e2e/guard.js`, which refuses the production project ref. Use local Supabase or an explicit non-production project. Do not add a bypass.

## 3. Stack
Next.js 16 App Router (`next` 16.2.9), React 19, Tailwind 4, mostly JS/JSX with some TS (`tsconfig.json`, `types.ts`, data files). Path alias `@/` -> `src/`. Deployed on Vercel (push to `main` auto-deploys, so `main` must always build). Auth and server data use **Supabase** (`@supabase/supabase-js`, `@supabase/ssr`; helpers in `src/lib/supabase/`). SQL lives in `supabase/migrations/` and is **applied by hand** in the Supabase SQL editor — CI does not apply it.

**Storage is not "localStorage only".** When `NEXT_PUBLIC_SERVER_AUTH` is `"true"` at build time, accounts, parent–child links, homework, rewards, learning trials, mock-exam attempts, ClewQuest character state and similar records go to Supabase via `src/app/api/*`. The browser still keeps **`genius_*` localStorage / sessionStorage** keys for client progress, review stores, and legacy/local flows. Those keys must never be deleted or wiped on load (see §5).

localStorage / sessionStorage keys still referenced in `src/`:
| Key | Where | Content |
|---|---|---|
| `genius_users_v2` | `appStore.js` | local/legacy accounts |
| `genius_progress_v2` | `appStore.js` | progress keyed `userId_grade_subject` |
| `genius_zh_review_v2` | `lib/zhReview.js` | Chinese vocab Leitner store, scoped `<user>_zh` |
| `genius_en_review_v2` | `lib/vocabReview.js` | English vocab Leitner store, scoped `<user>_en` |
| `genius_zh_unknown_v1` | `components/ExamSession.js` | words the student tapped as unknown |
| `genius_zh_session_unknown` / `genius_en_session_unknown` (sessionStorage) | review libs | words tapped this session |
| `genius_exam_inprogress_v1`, `genius_learning_sync_v1`, `genius_server_import_v1`, `genius_user_record`, `genius_wrong_answers_sync_v1` | various `src/` files | in-progress exam, sync/import helpers |

`genius_admin` is a seeded admin id (`ADMIN_USER` in `appStore.js`), not a storage key. Demo users still exist as client seed data (`SEED_USERS` in `appStore.js`); do not document or repeat their passwords. A "Try Demo Account" box is gone; `NEXT_PUBLIC_SHOW_DEMO` only controls extra demo seeding in `ClaudeApp.js`.

### Feature flags
Client flags are `NEXT_PUBLIC_*` env vars. Next.js **inlines them at `next build`**, so a flag change takes effect only after a new deploy of that environment. In code they are on only when the value is the string `"true"`; **otherwise they default OFF**. Production and Preview can differ because they are built with different env. Do not assume production values from this repo — they are not committed. Current production notes belong in `HANDOFF_MASTER.md`.

Canonical definitions:
- `src/lib/supabase/config.js` — most server-feature flags
- `src/lib/clewquest/config.js` — `clewquestEnabled()` (`NEXT_PUBLIC_CLEWQUEST_ENABLED`)
- `src/components/clewquest/AuthScreens.js` — `NEXT_PUBLIC_NEW_LANDING_ENABLED`
- `src/app/ClaudeApp.js` — `NEXT_PUBLIC_SHOW_DEMO`, `NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED`

| Env var | Code name | Default | Meaning (from code comments) |
|---|---|---|---|
| `NEXT_PUBLIC_SERVER_AUTH` | `SERVER_AUTH` | off | Supabase server accounts. Most features below also require this. |
| `NEXT_PUBLIC_WRONG_ANSWERS_SYNC_ENABLED` | `WRONG_ANSWERS_SYNC` | off | Sync wrong answers to the server; needs `SERVER_AUTH`. |
| `NEXT_PUBLIC_PARENT_HOMEWORK_ENABLED` | `PARENT_HOMEWORK` | off | Parent homework from mistakes; needs `SERVER_AUTH`. |
| `NEXT_PUBLIC_REWARDS_ENABLED` | `REWARDS` | off | Stickers, Saturday weekly review, credit ledger; needs `SERVER_AUTH`. Cash-out min/limit are settings behind this flag + migration `20261209000000_rewards_cashout_settings.sql` (fail-soft if the SQL is not applied). There is no separate cash-out env flag. |
| `NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED` | `LEARNING_DASHBOARD` | off | Mastery / cause dashboard; needs `SERVER_AUTH` + `20261127000000_learning_trials.sql`. |
| `NEXT_PUBLIC_ANSWER_TIMING_ENABLED` | `ANSWER_TIMING` | off | Answer timing + practice session log; needs `SERVER_AUTH` + `LEARNING_DASHBOARD`. Fail-soft without `20261208000000_answer_timing.sql`. |
| `NEXT_PUBLIC_MOCK_EXAMS_ENABLED` | `MOCK_EXAMS_ENABLED` | off | Mock exams from real past papers; needs `SERVER_AUTH` + `20261129000000_exam_attempts.sql`. |
| `NEXT_PUBLIC_CHINESE_MOCK_ENABLED` | `CHINESE_MOCK_ENABLED` | off | Chinese mock papers; needs `SERVER_AUTH` + `MOCK_EXAMS_ENABLED`. Only papers in `src/data/papers/zh_marks.json` are offered. With the flag off, no Chinese paper is listed. |
| `NEXT_PUBLIC_PARENT_DETAIL_ENABLED` | `PARENT_DETAIL` | off | Parent wrong-answer detail and concept weak spots; needs `SERVER_AUTH`. Works before `20261210000000_parent_detail.sql` (tags just cannot be saved yet). |
| `NEXT_PUBLIC_CLEWQUEST_ENABLED` | `clewquestEnabled()` | off | ClewQuest Phase 1 (islands, character, thread). Needs `SERVER_AUTH`. |
| `NEXT_PUBLIC_NEW_LANDING_ENABLED` | `NEW_LANDING` in `AuthScreens.js` | off | Logged-out first screen: `NewLanding` (labyrinth) vs `LegacyLanding` (four islands). See §3a. |
| `NEXT_PUBLIC_SHOW_DEMO` | `SHOW_DEMO` | off | Extra demo-user seeding only; the old demo shortcut box is gone. |
| `NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED` | `GOOGLE_LOGIN` | off | Google OAuth; comment in code says the provider is not configured yet. |

`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are config, not feature flags. Server-only send switches such as `WHATSAPP_ENABLED` and `EMAIL_ALERTS_ENABLED` also default off unless `"true"`. `.env.example` lists some names but not every flag above.

### 3a. Logged-out landing
`PreLoginLanding` in `src/components/clewquest/AuthScreens.js` is the first screen for logged-out visitors.
- Flag on: `NewLanding` — labyrinth / variant E (navy maze, red thread to a graduation cap, Student and Parent stitch cards, Sign up). Student opens student login; Parent opens the parent login tab. No sample-question button.
- Flag off: `LegacyLanding` — four-islands art, "Untangle PSLE. Master the Maze.", Log in / Sign up.

The labyrinth UI landed on `main` in #151 (`7ea557fa43`) and was fixed in #153 (`3428e8d`, 28 Nov 2026): CSS stitch borders (not canvas) and a shorter hero on short viewports so Sign up stays visible.

## 4. Never hand-edit generated files
Edit the source, rerun the generator, commit both. Generated headers say `GENERATED` / `DO NOT EDIT`.

| Generated file | Source -> generator |
|---|---|
| `src/data/p3/english/wa1_practice.ts` | `20260622_WA1_complete.json` (+ `comp60_FINAL_8type_backup.json`) -> `node build_wa1_practice.js` (self-check ends with `ALL PASS (0 failures)`) |
| `src/data/p3/english/comprehension_generated.ts` | header says AUTO-GENERATED 8-type comprehension; produced from `comp60_*.json` / `build_wa1_practice.js`. **TODO** confirm exact generator |
| `src/data/p3/chinese/wa1_practice.ts` | `wa1_zh_complete.json` -> `python3 emit_ts.py` (round-trip check built in). `generate_wa1_zh.js` produced the JSON originally (needs API key); `build_wa1_practice_zh.js` is an alternate convert/validate/emit path |
| `src/data/p3/chinese/wa1_drill.ts` | `wa1_zh_drill.json` -> `python3 emit_ts.py` (drill-only sets; drill JSON from `tools/gen/gen_zh_items.py`) |
| `src/data/p3/chinese/wa1_bank.json` | `wa1_zh_complete.json` -> `tools/bank/build_zh_bank.py` (`emit_ts.py` calls it) |

Notes:
- Root `wa1_practice.ts` is a deprecated stub; the app does not import it.
- English hints: author in `en_patch_SXX.json`, merge with `en_hints_merge.py`, then rebuild.
- Chinese partial fixes: `merge_patch.py` / `wa1_patches/`, then `python3 emit_ts.py`.
- Data files under `src/data/p3/*/papers/` are hand/OCR-authored past papers (not generated). **TODO** confirm.

## 5. Content and data rules
- **`retry_hint` must never leak the answer** (nor a multi-word answer's component words, unless shared by 2+ options). Format: point at the deciding clue in CAPS + a question the student asks themself + one transferable rule; 1–2 sentences, <= 260 chars. `learning_tip` / `trap_type` may reveal the answer and are for post-answer explanation only. Verify with `python3 verify_all_sets.py` and `python3 audit_hints.py` (0 violations).
- **Chinese explanations use the 3-layer format**, newline-separated: (1) verdict, (2) why each wrong option fails, (3) `【…的方法】` transferable rule. VocabMatch/Reading explanations are single paragraphs. `explanation_en` is a short single paragraph — do not make it 3-layer.
- Chinese exam screens are Chinese only; English appears only in word popups, explanations and Translate. **No Korean in student-facing UI.** Chinese text in Chinese papers is allowed. (See `ZH_EXPANSION_RULES.md`.) Enforced by `tools/no_korean_selftest.mjs` (also run as `prebuild`).
- **No emoji** in app UI source. Enforced by `tools/no_emoji_selftest.mjs` (also run as `prebuild`).
- Editing items: the wrong word's **first occurrence** in the sentence must be the underlined spot (renderer uses `indexOf`).
- **Never delete student progress or `genius_*` localStorage.** Never reintroduce code that resets progress on load (an earlier "one-time reset" block wiped students' history on every login). A wipe must be an explicit admin action.
- **Any storage-shape change needs a migration that preserves existing data** (additive fields, defaults via `ensureLedgerFields`-style helpers). Don't rename keys without migrating.
- **New SQL must be additive only:** `add column if not exists`, new tables, new constraints added if missing. Do not drop tables or columns, and do not write `DELETE`/`TRUNCATE` of student or parent data. Some older migrations recreate RLS policies with `drop policy if exists` — do not treat that as a licence to remove data. Prefer fail-soft in app code when a new column is not applied yet. Never invent a "rotate" or destructive cleanup of auth/picture-login secrets.

## 6. Learning engine (summary from code)
- **Trials & ledger** (`lib/trialLedger.js`): every graded item -> `trials[]`; per-skill `skillLedger` with first-try correct, hinted, guessed, re-error, delayed success, transfer, and `theta` (first-try +0.15(1-t), wrong -0.25t, delayed success +0.25(1-t), guessed unchanged). Modes: `exam`, `mock`, `drill`, `review`, `gate`. Only exam/mock (KPI) and exam/mock/drill (mastery) count; `review` and `gate` never feed mastery. When the learning-dashboard flag is on, trials are also synced to the server (`src/lib/serverClient.js`).
- **Tickets** (`lib/tickets.js`): a wrong, hinted or guessed-correct answer opens a ticket on its skill. Drill serves *different* items of that skill (seed item and exact duplicates never re-served). **Graduation: first-try correct on >= 2 distinct items in >= 2 distinct sessions.** Leitner box 1–4, **round spacing 1/2/4/8 sessions**; a failure resets to box 1. Failing the skill again in a real round pulls the ticket forward. English uses runtime bank `bankFromIndex` (skill or `sec:<SectionType>`).
- **Adaptive scheduler** (`lib/scheduler.js`): 10-item round = **40% due tickets, 30% adjacent skills (theta 0.5–0.7), 20% maintenance (theta >= 0.8, unseen >= 4 sessions), 10% exploration (never attempted)**; shortfall filled adjacent -> tickets -> maintenance -> weakest.
- **Review rounds** (`lib/reviewRounds.js`, `components/ReviewRounds.js`): re-solve a past round's wrong items (recognition only; logged as mode `review`, never counts as mastery). Synthesis/SentenceCraft are not auto-graded and skipped.
- **Vocab Leitner gate**: Chinese `lib/zhReview.js` + `ZhReviewGate.js`; English `lib/vocabReview.js` (`makeReviewStore('en')`) + `EnReviewGate.js`. Review-only (no new words), **max 10 words per round**, from words tapped as unknown, wrong-answer core words, and guessed items; box 1–4, spacing 1/2/4/8, mastered after correct answers in 2 distinct sessions. Design: `ZH_P4_REVIEW_GATE_DESIGN.md`.
- **Anti-guess** (`lib/antiGuess.js`, P5): deliberately minimal. Flags only *correct* answers committed faster than readable (gap < 700 ms between taps; first tap < 600 ms; pages with >= 2 items). Never lowers score; flagged items go to review/tickets. English uses `sessionUtils.guessFlag` floors (MCQ 1500 ms etc.). Principle: a student who really solved it feels nothing.
- **KPI** (`components/KpiCard.js`, `trialLedger.firstTryStats`): first-try rate, re-error rate, delayed success, transfer; weak skills = highest re-error with >= 3 attempts. The old "Avg" metric is not used.
- **Chinese skills**: 14 in `wa1_bank.json`: tongyinzi, xingjinzi, shengdiao, duoyinzi, shengmu_yunmu, vocab_in_context, jinyici, liangci, dapei, detail, inference, main_idea, yufa, lianci.
- **Daily flow**: 60 generated sets per language (English S01–S60 x 33 items; Chinese ZS01–ZS60); every 10th session is a flagged mock (`isMockDue` in `ClaudeApp.js`).
- **Parent mistakes** (`components/ParentDashboard.js`): lists mistakes for review. When server flags are on, parent views also read server APIs (`src/app/api/parent/*`) rather than local data only.
- **ClewQuest thread** (flag `NEXT_PUBLIC_CLEWQUEST_ENABLED`): first-try correct awards 1 thread, correct after a hint 0.5 (`src/lib/clewquest/config.js`). Independent of exam scoring. Stage 1–5 are reachable in Phase 1; stage 6+ is data only. Math/Science islands are `coming_soon`.

## 7. Do-not-touch list (without an explicit request)
- Generated files in §4 (edit sources + regenerate).
- `20260622_WA1_complete.json`, `wa1_zh_complete.json`, `seed_*.json`, `zh_dict.json`, `wa1_zh_dict/` — source-of-truth data; change only via the documented pipelines.
- `src/lib/trialLedger.js`, `tickets.js`, `scheduler.js` constants (`INTERVAL`, `MIX`, graduation rule) and `antiGuess.js` `GUESS_CFG` — product-locked; propose changes in an issue first.
- `src/app/ClaudeApp.js` / `src/app/appStore.js` storage keys and load path (see §5).
- Root scripts and files — don't move or rename (pipelines depend on paths). Dated one-off `fix_*.py` / `en_patch_*.json` are history, not to be re-run casually.
- `.github/workflows/`.
- `src/lib/step2_lib_reviewRounds.js`, `src/components/step2_component_ReviewRounds.js`: look like stale step copies. **TODO** confirm unused before touching or deleting.
- Picture-login server secrets (env); do not commit, document values, or rotate them unless the owner explicitly asks.

## 8. Run & verify
```
npm install
npm run dev          # local dev server
npm run build        # must compile before any PR touching src/ (runs prebuild: no_korean + no_emoji)
npm run typecheck    # tsc --noEmit
npm run selftest     # all node self-tests listed in package.json (includes no_korean, no_emoji, zh_wa1_selftest, exam, rewards, clewquest, …)
node zh_wa1_selftest.js        # Chinese schema/validator selftest: expect 27 pass / 0 fail (re-run to confirm)
node build_wa1_practice.js     # English regenerate + self-check: ALL PASS (0 failures)
python3 verify_all_sets.py     # English independent full check (hint leaks, cloze, editing): 0 violations
python3 audit_hints.py         # re-checks every retry_hint
node zh_wa1_validate.js        # Chinese validator module (used by builders)
```
There is no lint script in `package.json`. Playwright e2e lives under `tests/e2e/` (`npm run e2e:local`, `npm run e2e:clewquest`) and **must not** be pointed at production Supabase (`tests/e2e/guard.js`). `zh_remediation_selftest.js` targets `src/lib/zhRemediation.js`, which no longer exists, so it is stale. For UI changes, run `npm run dev` and spot-check; state if you couldn't.

## 9. Roadmap and current caveats
The old "minimal server is next" item is outdated: Supabase auth and server APIs are in the repo, behind flags. See `HANDOFF_MASTER.md` for what is on `main` now.

Still open in the repo (not a complete product backlog):
- Math and Science islands are `coming_soon`.
- ClewQuest shop is browse-only (`shopEnabled` placeholder; `economy.enabled` is false). Stages 6–8 are not reachable in Phase 1.
- Concept / trap-type taxonomy v1 is a draft (`docs/taxonomy.md`, `src/data/taxonomy/taxonomy.json`) and is not wired into the student UI.
- Client seed/demo users and leftover localStorage account stores remain; do not add more hardcoded credentials, and never print passwords.
- `NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED` is off; the code comments that OAuth is not configured yet.
- Chinese WA1 ZS13–ZS60 explanations were machine-validated; a human quality spot-audit is still outstanding (`HANDOFF_MASTER.md` as of the previous refresh).
- Final explanation / answer QA across all content is still a goal.
- `zh_remediation_selftest.js` and the `step2_*` review-round copies look stale. **TODO** confirm unused.

## 10. Reference docs
- `HANDOFF_MASTER.md` — current status, flags in production (operational notes), migrations, pipelines (start here for "what is true today").
- `docs/design/clewquest-phase1-spec.md` — ClewQuest Phase 1 design.
- `docs/design/mock-exams-v1.md` — mock exams phase 1.
- `EN_WA1_HANDOFF_v1.md` — English WA1 hint/answer pipeline, schema pitfalls, defect history.
- `DECISIONS_FOR_REVIEW.md` — judgment calls made on English data (answer-key changes, added distractors) awaiting owner review.
- `ZH_WA1_HANDOFF_v10.md` — latest Chinese WA1 spec: 60/60 data, 3-layer explanations, field contract, maintenance steps.
- `RESUME_STATE.md` — short Chinese resume memo (v10 baseline).
- `ZH_P4_REVIEW_GATE_DESIGN.md` — vocab review gate (Leitner) design.
- `ZH_P5_ANTIGUESS_DESIGN.md` — anti-guess design and locked principle.
- `ZH_EXPANSION_RULES.md` — language/popup/working rules for new grades, exams, subjects.
- `ZH_VOCAB_POPUP_PLAN_v1.md` — word popup / unknown-word gate plan.
- `ZH_WA1_EXPL_QUALITY_PLAN.md` — Chinese explanation quality plan.
- `P3_AUDIT_REPORT.md` — word-popup full audit (23,444 taps, 0 errors).
- `P1_coverage_report.md`, `P2_BATCH1_REPORT.md`, `zh_vocab_incon_report.md`, `duoyinzi_cursor_notes.md` — Chinese vocab/duoyinzi work reports.
- `docs/handoff/` — Chinese WA1 source analysis and OCR; `docs/archive/` — superseded handoffs and old new-chat prompts.
