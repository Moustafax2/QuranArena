# 5.3 Migrations: the schema's history

## Concept: what a migration is

The database's structure (tables, columns, constraints, functions, permissions) is its **schema**. A **migration** is a SQL file that changes the schema one step. Migrations are applied in order, once each, and the database records which ones it has run. Applying all of them to an empty database rebuilds the current schema from nothing, which is exactly what your practice tool does on every start.

Why not just edit the database by hand in the Supabase dashboard? Because then:
- nobody can see what changed or why,
- your local database, a teammate's, and production slowly drift apart,
- you can't rebuild the database from scratch (for tests, for a new environment, after a disaster).

With migrations, the schema lives in git next to the code that depends on it, reviewed in pull requests like any other change.

```mermaid
flowchart LR
    E["Empty database"] --> M1["001 initial schema"] --> M2["002 flashcards"] --> M3["... 012 revoke grants ..."] --> M4["014 atomic multiplayer"] --> M5["017 review limit"] --> S["Current schema"]
```

## The rule: append-only

**Once a migration has been applied anywhere that matters (production, a teammate's machine), never edit it.** The database won't re-run an already-applied file, so an edit silently does nothing there, while fresh databases get the edited version. The two diverge.

To change something, add a new migration. Quran Arena's later migrations say this explicitly at the top: *"Append-only: earlier migrations are unchanged."* For example, the review-limit check from 002 (`0..500`) isn't edited in place; [`017_flashcard_review_limit_max_9999.sql`](../../supabase/migrations/017_flashcard_review_limit_max_9999.sql) drops it and adds a new one.

## Reading the history

The migrations tell the project's story. Read the header comment of each one; they're unusually well written.

| File | What changed | Why |
|---|---|---|
| [001](../../supabase/migrations/001_initial_schema.sql) | players, rooms, room_players, games, rounds, answers, friends, verse_mistakes, RLS policies | the hackathon's multiplayer backend |
| [0021](../../supabase/migrations/0021_qf_user_profile_fields.sql) | `qf_email`, `last_login_at` on players | storing Quran.com profile info |
| [002](../../supabase/migrations/002_flashcard_schema.sql) | lexical_entries, user_flashcards, review_log, user_preferences | the flashcard system |
| [003](../../supabase/migrations/003_add_game_modes.sql) | more allowed `game_mode` values | word-meaning and fill-in-blank modes |
| [004](../../supabase/migrations/004_atomic_score_rpc.sql) | `increment_player_score`, `increment_player_stats` functions | first fix for score race conditions |
| [005](../../supabase/migrations/005_room_player_status.sql), [006](../../supabase/migrations/006_room_player_heartbeat.sql) | `status`, `left_at`, `last_seen_at` on room_players | leaving games, detecting disconnects |
| [0071](../../supabase/migrations/0071_progress_analytics.sql) | trivia mode, prompt location columns, flashcard source columns, memorization_attempts | the progress dashboard |
| [007](../../supabase/migrations/007_game_invitations.sql), [008](../../supabase/migrations/008_friend_request_metadata.sql) | game_invitations, `friends.requested_by` | social features |
| [009](../../supabase/migrations/009_privacy_controls.sql), [010](../../supabase/migrations/010_privacy_lifecycle.sql) | consent, export, deletion, guest expiry, erasure ledger, multiplayer tables closed to the public | privacy compliance |
| [011](../../supabase/migrations/011_flashcard_scheduler_sync.sql) | `sm2_state`, algorithm choice, FSRS params on the server | flashcard settings synced across devices |
| [012](../../supabase/migrations/012_revoke_client_grants.sql) | all public grants revoked, legacy RLS policies dropped | security audit finding M13 (lesson 5.4) |
| [013](../../supabase/migrations/013_flashcard_max_interval_36500.sql) | data fix: saved max interval 365 → 36500 | a changed default |
| [014](../../supabase/migrations/014_multiplayer_atomic_transitions.sql) | every multiplayer transition as one SQL function | race conditions, audit H1/M3/H5 (lesson 5.5) |
| [016](../../supabase/migrations/016_flashcard_review_limit_default_200.sql), [017](../../supabase/migrations/017_flashcard_review_limit_max_9999.sql) | review limit default 200, max 9999 | matching Anki's defaults |

You can see a pattern: a hackathon schema built fast (001 to 0071), followed by a careful audit phase (009 onwards) that hardened security, privacy and concurrency. The comments mention audit finding ids (M13, H1, H5...) that refer to documents in [`docs/`](../../docs/).

## Ordering quirks

Supabase applies migrations in **plain string order** of the file names. That makes some names here surprising:

- `0021_qf_user_profile_fields.sql` sorts **between `001_` and `002_`**, because comparing character by character, `"0021"` and `"002_"` match until the fourth character, and `'1'` comes before `'_'`.
- `0071_progress_analytics.sql` sorts **before** `007_game_invitations.sql` for the same reason.
- There's no `015`. Migration 014's header says it's a reduced version of one from another branch; 015 presumably stayed there.

These names work, but they're a trap: run `ls supabase/migrations` and the order isn't what the numbers suggest. Supabase's own CLI names new migrations with a timestamp (`20261219120000_add_x.sql`), which avoids this. If you add a migration, follow whatever convention the team agrees, but make sure it sorts *after* everything that's already applied.

## Writing safe migrations

Patterns the repo uses, worth copying:

- **Idempotent statements**: `add column if not exists`, `create index if not exists`, `drop policy if exists`. Running the file twice changes nothing the second time, which makes recovering from a half-failed deploy much safer.
- **Transactions**: many migrations wrap everything in `begin; ... commit;` so a failure halfway leaves nothing applied.
- **Data migrations are deliberate**: 013 changes saved values only where they exactly equal the old default (`= '365'`), so users' own choices are kept, and the comment records that "the user decided" this.
- **Defaults vs existing rows**: 016 changes a column *default*, which only affects new rows. Its comment says so, because that's easy to misunderstand.
- **Comments explain why**, not just what.

## The Supabase CLI and a local stack

For working on the real app, the Supabase CLI (a devDependency in `package.json`) runs the whole Supabase stack in Docker on your machine: Postgres, the REST API, Studio (a web UI), Edge Functions.

```bash
npx supabase start            # start everything; prints local URLs and keys
npx supabase db reset         # recreate the local database and apply all migrations
npx supabase migration new add_something   # create a new, timestamp-named migration file
npx supabase functions serve  # run the Edge Functions locally
npx supabase stop
```

[`supabase/config.toml`](../../supabase/config.toml) configures the local stack: the API on port 54321, Postgres on 54322, Studio on 54323, Postgres version 17, and `max_rows = 1000` (lesson 5.4 explains why that number matters). To point the app at the local stack, set `NEXT_PUBLIC_SUPABASE_TARGET=local` and the `_LOCAL` variables in `.env.local` ([`src/lib/supabase/env.ts`](../../src/lib/supabase/env.ts) picks them).

Deploying migrations to the hosted project is done with `npx supabase db push` (or through the dashboard) by whoever manages production. Module 08 covers the release checklist.

[`supabase/operations/`](../../supabase/operations/) holds SQL that isn't a migration: one-off operational scripts run by hand in production, like scheduling the privacy cleanup job ([`schedule-privacy-cleanup.sql`](../../supabase/operations/schedule-privacy-cleanup.sql)) and a release verification query.

## Exercises

**5.3.1** Run `node course/05-supabase/tools/db.mjs --upto 001` and describe the `rooms` table. Then run with `--upto 0071` and describe it again. What changed? Which migrations changed it?

**5.3.2** Using `ls supabase/migrations | sort`, write the true order of application. Explain in one sentence why `0071` runs before `007`.

**5.3.3** Write (but don't commit) a new migration `misc/course-playground/018_room_name.sql` that adds an optional `name text` column to `rooms`, limited to 40 characters with a check constraint, written idempotently. Apply it by running the practice database and pasting it in. Then run it a second time and confirm nothing fails.

**5.3.4** Read [`017_flashcard_review_limit_max_9999.sql`](../../supabase/migrations/017_flashcard_review_limit_max_9999.sql) in full. Why does it loop over constraints instead of just writing `alter table ... drop constraint user_preferences_daily_review_cards_limit_check`? What does that tell you about environments that might have been set up differently?

**5.3.5** (Needs Docker.) Install Docker Desktop, run `npx supabase start`, open Studio at http://localhost:54323, and find the tables. Run `npx supabase db reset` and watch the migrations apply. Stop it with `npx supabase stop`.

---

Next: [5.4 Supabase: keys, roles, grants and RLS](04-supabase-security.md)
