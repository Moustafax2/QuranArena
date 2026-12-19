# 5.2 The Quran Arena data model

This lesson goes through every table. Keep the practice database open and run `\d <table>` for each one as you read.

## The whole schema

```mermaid
erDiagram
    players ||--o{ room_players : "member of"
    players ||--o{ rooms : "hosts"
    rooms ||--o{ room_players : "has"
    rooms ||--o{ games : "runs"
    games ||--o{ game_rounds : "has"
    game_rounds ||--o{ round_answers : "receives"
    players ||--o{ round_answers : "gives"
    players o|--o{ games : "wins"
    rooms ||--o{ game_invitations : "for"
    players ||--o{ game_invitations : "sends"
    players ||--o{ friends : "player_a / player_b"
    players ||--o{ verse_mistakes : "struggles with"
    players ||--o{ user_flashcards : "studies"
    lexical_entries ||--o{ user_flashcards : "word_id"
    user_flashcards ||--o{ review_log : "reviewed in"
    players ||--o| user_preferences : "has"
    players ||--o{ memorization_attempts : "records"
    players ||--o{ privacy_consents : "gives"

    players {
        uuid id PK
        text quran_foundation_uid UK "null = guest"
        text display_name
        int total_points
        int total_wins
        int session_version
        timestamptz last_active_at
    }
    rooms {
        uuid id PK
        char6 code UK
        uuid host_id FK
        text game_mode
        text status "lobby / in_progress / finished"
        jsonb settings
    }
    room_players {
        uuid room_id PK
        uuid player_id PK
        int score
        text status "active / left"
        timestamptz last_seen_at
    }
    games {
        uuid id PK
        uuid room_id FK
        int total_rounds
        timestamptz ended_at
        uuid winner_id FK
    }
    game_rounds {
        uuid id PK
        uuid game_id FK
        int round_number
        text prompt_verse_key
        text correct_verse_key
        jsonb options
        timestamptz started_at
        timestamptz ended_at
    }
    round_answers {
        uuid id PK
        uuid round_id FK
        uuid player_id FK
        bool is_correct
        int points_awarded
    }
    user_flashcards {
        uuid id PK
        uuid user_id FK
        text word_id FK
        text status
        jsonb fsrs_state
        jsonb sm2_state
    }
    review_log {
        uuid id PK
        uuid card_id FK
        int rating "1-4"
        int state_before
        int state_after
    }
```

The tables fall into five groups.

## 1. Identity: `players`

One row per person, account or guest. Built up over several migrations (001, 0021, 009, 010):

- `id`: the app's own id, used as the foreign key everywhere.
- `quran_foundation_uid` (`unique`): the user's id at Quran Foundation (the `sub` claim from sign-in, Module 06). **`null` means a guest.** Guests are real rows, so they can join games and score points, but they're deleted after 24 hours of inactivity (lesson 5.5).
- `qf_email`, `last_login_at` (migration [0021](../../supabase/migrations/0021_qf_user_profile_fields.sql)).
- `session_version` (migration [009](../../supabase/migrations/009_privacy_controls.sql)): a counter stored inside each session cookie too. Incrementing it in the database instantly invalidates every existing session for that player ("sign out everywhere"), because cookies carrying the old number no longer match. Module 06 shows the check in `session.ts`.
- `last_active_at` (migration [010](../../supabase/migrations/010_privacy_lifecycle.sql)): drives guest expiry.
- `total_points`, `total_wins`: lifetime stats, updated when a game finishes.

The TypeScript mirror is in [`src/lib/supabase/types.ts`](../../src/lib/supabase/types.ts) under `players` (`Row`, `Insert`, `Update`, Module 02). [`useAuth.ts#L11`](../../src/lib/hooks/useAuth.ts#L11) uses it: `type Player = Database["public"]["Tables"]["players"]["Row"];`.

## 2. Multiplayer: `rooms` → `room_players` → `games` → `game_rounds` → `round_answers`

Follow one game through the tables:

1. The host creates a **room** with a random 6-character `code`, a `game_mode`, and `settings` (jsonb: number of rounds, time per question, scope filters). `status` starts as `lobby`.
2. Each person in the room has a **room_players** row. Its primary key is the pair `(room_id, player_id)`, a *composite key*, so nobody can be in the same room twice. `score` is the score in the current game. `status` becomes `left` when they leave (rows are kept, not deleted, so scores stay attributable) and `last_seen_at` is updated by heartbeats, which is how the server spots players who closed the tab.
3. Starting creates a **games** row with `total_rounds`.
4. All questions are generated up front and stored as **game_rounds**, numbered 1..N, with the prompt, correct answer and `options` (jsonb array). Rounds open one at a time: `started_at` set means open, `ended_at` set means closed. Storing them up front means every player sees the same questions and the correct answer stays on the server.
5. Each answer is a **round_answers** row, `unique (round_id, player_id)`, with the server's receive time and points.
6. When the last round ends, `games.ended_at` and `winner_id` are set, the room becomes `finished`, and players' lifetime stats are updated.

Supporting tables:
- **game_invitations** (migration [007](../../supabase/migrations/007_game_invitations.sql)): invite a friend to a room. It stores the invitee's Quran Foundation id and display info (they might not have a `players` row yet). Unique per `(room_id, invitee_qf_user_id)`.
- **verse_mistakes**: `(player_id, verse_key)` with a count, incremented on every wrong multiplayer answer. Feeds the "verses to review" hotspots on the progress page.

Migration [0071](../../supabase/migrations/0071_progress_analytics.sql) added `game_mode`, `prompt_surah_id`, `prompt_juz_number` and `prompt_page_number` to `game_rounds`. These could be derived from `prompt_verse_key`, but storing them (*denormalising*) lets the progress dashboard group by juz, surah or page with simple indexed queries.

## 3. Social: `friends`

```sql
create table friends (
  player_a uuid not null references players(id),
  player_b uuid not null references players(id),
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  primary key (player_a, player_b),
  check (player_a < player_b)
);
```

The `check (player_a < player_b)` is a neat trick. A friendship between X and Y could be stored as (X, Y) or (Y, X), which would allow duplicates and make lookups awkward. Forcing the smaller id first means each pair has exactly **one** possible row. Migration [008](../../supabase/migrations/008_friend_request_metadata.sql) added `requested_by` (who sent the request) with a check that it's one of the two.

## 4. Flashcards: `lexical_entries`, `user_flashcards`, `review_log`, `user_preferences`

From [`002_flashcard_schema.sql`](../../supabase/migrations/002_flashcard_schema.sql), plus [011](../../supabase/migrations/011_flashcard_scheduler_sync.sql), [016](../../supabase/migrations/016_flashcard_review_limit_default_200.sql), [017](../../supabase/migrations/017_flashcard_review_limit_max_9999.sql):

- **lexical_entries**: the shared dictionary of Quranic words (verbs, nouns, particles): `word_id`, root, lemma, forms, translation, examples. Read-only for the app; filled by `scripts/seed-lexical.ts` (Module 08).
- **user_flashcards**: one row per (user, word), `unique (user_id, word_id)`. `status` says whether the word is in the study bank. `fsrs_state` (jsonb) holds the FSRS scheduler's state for this card (due date, stability, difficulty...), and `sm2_state` the state for the "Classic" SM-2 algorithm. Module 07 explains both algorithms.
- **review_log**: one row per review: rating 1 to 4 (Again, Hard, Good, Easy), FSRS state before and after, duration, session. This is the history for statistics, and lets undo work.
- **user_preferences**: one row per user (`user_id` is the primary key, so at most one), with checks bounding every limit. A trigger keeps `updated_at` current (lesson 5.5).

Note the foreign key `word_id text references lexical_entries(word_id)`: a foreign key can point at any `unique` column, not just a primary key.

## 5. Memorization and privacy

- **memorization_attempts** ([0071](../../supabase/migrations/0071_progress_analytics.sql)): results of the memorization tester. Note `unique (player_id, client_attempt_id)`: the browser generates an id for each attempt and may upload it more than once (it queues attempts offline and retries). The unique key makes retries harmless: a duplicate is rejected instead of counted twice. This property is called **idempotency** and it matters whenever a client retries.
- **privacy_consents** ([009](../../supabase/migrations/009_privacy_controls.sql)): consent receipts: which policy version, when accepted, when withdrawn. `player_id` can be `null` for a receipt not yet linked to an account.
- **privacy_erasure_ledger** and **privacy_deletion_events** ([010](../../supabase/migrations/010_privacy_lifecycle.sql)): minimal records that a deletion happened, so a deleted account can be deleted again if an old backup is ever restored, and so a deletion request delivered twice is processed once. Module 06.

## Design patterns to recognise

| Pattern | Where | Why |
|---|---|---|
| Surrogate `uuid` keys | every table | ids reveal nothing and can be generated anywhere |
| Composite primary key | `room_players`, `friends`, `verse_mistakes` | the pair *is* the identity |
| Status columns with `check` | `rooms.status`, `room_players.status`, `user_flashcards.status` | explicit lifecycle; invalid states impossible |
| Soft state over deletion | `room_players.status = 'left'` | keep history consistent |
| jsonb for evolving shapes | `settings`, `fsrs_state`, `options` | flexible, but needs app-side validation |
| Unique key for idempotency | `round_answers`, `memorization_attempts` | retries and double-submits are harmless |
| Cascading deletes | flashcards, reviews, preferences, consents | deleting a player removes their data |

## Exercises

**5.2.1** Without looking at the diagram, draw the multiplayer tables and their keys on paper. Then check yourself with `\d` in the practice database.

**5.2.2** Try to insert a friendship with the larger id first. What happens? Write the query that lists all of one player's friends, whichever column they're in.

**5.2.3** Which tables have `on delete cascade` from `players`, and which don't? (`grep -n "references players" supabase/migrations/*.sql`.) For the ones that don't, how does a player ever get deleted? (Hint: read `delete_player_data` in [`009_privacy_controls.sql`](../../supabase/migrations/009_privacy_controls.sql).)

**5.2.4** Compare the `players` `Row` type in [`src/lib/supabase/types.ts`](../../src/lib/supabase/types.ts) with the columns from `\d players`. Do they match exactly? If someone adds a column in a migration and forgets the type, what breaks and what doesn't?

**5.2.5** Explain in your own words why `memorization_attempts` needs `client_attempt_id`, using the words "offline", "retry" and "idempotent".

---

Next: [5.3 Migrations: the schema's history](03-migrations.md)
