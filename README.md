# Lingua — Premium Spanish learning platform

Lingua is a full-stack, offline-first Spanish learning application for **Arabic** and **English** speakers. It runs as a responsive Progressive Web App (installable on Android and iOS via "Add to Home Screen") with a single codebase. It is built on **Next.js App Router**, **PostgreSQL + Drizzle ORM**, and **IndexedDB** for offline storage.

## Quick start

```bash
npm install
# .env: DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
npx drizzle-kit push          # apply schema
npm run dev                   # Starts on port 3000 (or automatically selects next free port like 3001 if 3000 is in use)
```

Seeding happens automatically on first request (levels, units, 90 lessons, demo data).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Learner (Arabic, progress + vocabulary + history seeded) | `demo@lingua.app` | `demo1234` |
| Admin | `admin@lingua.app` | `admin1234` |

You can also enter **guest mode** from the sign-in page: progress is queued locally in IndexedDB and can be synced after registering.

### Optional environment variables

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY` | Enables the AI conversation tutor. Without it, conversations use the clearly-labelled built-in rule-based tutor. |
| `OPENAI_MODEL` | Optional model override (default `gpt-4o-mini`). |

Translation uses the public MyMemory translation API through `/api/translate` (no key, anonymous 5,000 chars/day). **No offline translation model is bundled.** Cached translations work offline; live translation and pronunciation playback requirements are stated in the UI.

## Architecture

```
src/app/(pages)             App Router pages and route handlers
src/components              Reusable UI (shell, dashboard, lesson engine, chat, etc.)
src/db/schema.ts            Drizzle schema (users, sessions, curriculum, progress, SRS, ...)
src/lib/curriculum.ts       Authored A1–C2 curriculum and level metadata
src/lib/auth.ts             scrypt password hashing, SHA-256-hashed session cookies
src/lib/seed.ts             Idempotent demo + curriculum seeder
src/lib/learning.ts         Pure grading / SM-2 scheduling / analytics helpers
src/lib/practice.ts         Personalized, interleaved practice selection and offline scheduling
src/lib/practice-service.ts Per-user analytics and transactional, idempotent session recording
src/lib/conversations.ts    Bundled offline conversation scripts, daily rotation and turn grading
src/lib/plan.ts             Deterministic 150-day A1→C2 schedule, pacing and projections
src/lib/offline.ts          IndexedDB stores, lesson cache, account-scoped sync outbox
public/sw.js                Offline app-shell + lesson API cache
tests/                      Learning and practice unit tests
```

### Data model

`users`, `sessions`, `levels`, `units`, `lessons`, `progress`, `vocabulary`, `review_cards`, `practice_cards`, `practice_sessions`, `conversation_progress`, `learning_plans`, `activities`, `achievements`, `translations`, `conversations`, `content_packages`, `sync_events`, `ai_configs`.

Bundled conversation scripts are **not** stored in the database — they ship with the app so speaking practice is genuinely offline. Only per-learner scores and streaks are persisted (`conversation_progress`), keyed by `(user, conversation, day)` so retries never inflate a streak.

## Implemented

- Email/password registration & login with hashed sessions, guest mode, onboarding assessment, profile preferences.
- Responsive shell (desktop sidebar / mobile bottom navigation), Arabic RTL + English LTR, light/dark themes.
- Dashboard: daily plan, CEFR progress, streaks, study time, weekly activity, due reviews, recommendations, word of the day, achievements.
- **90 complete published lessons across all six CEFR levels (A1–C2)** organized into 19 units (15 lessons each in A1, A2, B1, B2, C1, and C2). Every lesson includes contextual dialogues, 8 bilingual vocabulary entries (Spanish/Arabic/English), 5 useful phrases, practical grammar with examples, TTS playback, and 9 interactive exercises (MCQ, fill-in-the-blank, matching, word order, translation, listening, reading comprehension, error correction) with hints, explanations and a scored assessment.
- Lesson downloads to IndexedDB, offline lesson playback from cache, offline progress/vocabulary/review queue and `/api/sync` reconciliation.
- Vocabulary CRUD, flashcards, SM-2 spaced repetition, mistake-driven scheduling, TTS.
- **Daily Speaking** (`/app/speak`): 23 bundled everyday conversations covering all six CEFR levels with 107+ learner speaking turns — café, market, taxi, hotel, doctor, returns, flat viewing, bank, gym, job interview, cancelled flight, making friends, rescheduling, remote-work debate, supplier negotiation, news analysis, executive briefing, diplomatic pushback, academic defence and cultural bridging. Three scenarios rotate daily and match the learner's current level. Each turn gives a prompt in Arabic/English, grades the reply against the natural model (exact / partial / incorrect with token-overlap scoring), shows the model answer plus a culture note, and replays audio via browser TTS. The entire library ships inside the app bundle, so it works with **no network at all**; browser speech recognition is optional, clearly labelled, and never recorded by Lingua.
- **150-day plan** (`/app/plan`): a deterministic five-month A1→C2 route that schedules all 90 lessons across weighted level budgets (A1 ≈20 days … C2 ≈31 days), guarantees a conversation **and** retrieval practice every single day, and closes each level with a checkpoint. Learners can switch pace (20/30/45 min per day) or move the start date; completed lessons are preserved. The dashboard shows today's tasks, day X/150 and the projected C2 date.
- **Smart Practice** (`/app/practice`): a bilingual warm-up followed by short, interleaved meaning, listening, active-recall and context questions. It chooses words from attempted lessons, prioritizes due cards, revisits mistakes at the end of the session, and focuses on a weaker skill only when enough first-try answers exist. Correct, hinted and incorrect answers set different SM-2-inspired review intervals; scores and daily activity are stored transactionally and session IDs prevent double-counting during retries. An optional lesson focus is linked from each completed lesson.
- Smart Practice can use a previously cached set or downloaded lesson content offline; completed sessions are queued in IndexedDB and synced after sign-in/reconnection. Browser text-to-speech is optional and pronunciation is **not automatically assessed**. Guest data remains on the device until an account is available.
- Translator with four directional pairs + heuristic auto-detection (labelled), history, favorites, copy, TTS, offline cache with explicit unavailability messaging.
- Conversation role-play with scenario prompts, CEFR difficulty, browser speech input where supported, corrections and tips. AI mode is used only when a server key exists.
- Admin console with role checks: overview analytics, users, lessons (publish controls), levels, units, vocabulary, translations, packages, AI configuration status; create/update/delete flows and confirmation dialogs.
- Loading skeletons, empty states, error banners, offline indicator, toasts, optimistic-ish local caching.

## Planned / intentionally out of scope for this release

- Additional elective/exam-prep modules (DELE/SIELE mock exam simulators) beyond the 90 core A1–C2 lessons.
- Native mobile binaries: the PWA is installable on Android/iOS; a Flutter wrapper can reuse these APIs when native distribution is required.
- Social sign-in providers (not configured in this sandbox; no fake buttons are shown).
- Bundled offline neural translation models and server-side speech recognition (browser Web Speech API used instead).
- Backup/restore UI and scheduled background sync worker (outbox sync currently runs on reconnect and via the Sync button).

## Tests

```bash
npx tsx --test tests/learning.test.ts tests/practice.test.ts tests/conversations.test.ts tests/plan.test.ts
npx next typegen
npx tsc --noEmit
npm run build
```

## Teaching approach

Smart Practice is informed by evidence on spaced practice and retrieval practice; it does not claim a guaranteed learning outcome or an objectively optimal review interval. See [IES: Organizing Instruction and Study to Improve Student Learning](https://ies.ed.gov/ncee/wwc/Docs/PracticeGuide/20072004.pdf) and Kim & Webb (2022), *The Effects of Spaced Practice on Second Language Learning* ([doi:10.1111/lang.12479](https://doi.org/10.1111/lang.12479)). Listening uses the device's browser voices, which vary by device.

## Deployment notes

- Use a managed PostgreSQL instance and set `DATABASE_URL`.
- Set `OPENAI_API_KEY` only on the server; never prefix it with `NEXT_PUBLIC_`.
- Serve over HTTPS so service workers and microphone access work on mobile.
- Run `npx drizzle-kit push` (or generate migrations with drizzle-kit) during deployment.
