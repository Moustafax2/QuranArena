# 5.5 Functions, transactions and race conditions

Multiplayer is where correctness gets hard: eight players answering within the same second, a host double-clicking Start, a heartbeat and an answer both trying to end the round. This lesson explains how the database keeps that correct, using migration [014](../../supabase/migrations/014_multiplayer_atomic_transitions.sql), the most sophisticated file in the repo.

## Concept: functions in the database

Postgres can store functions and run them next to the data. Two languages appear in the repo:

**`language sql`**: a single SQL statement.

```sql
-- from 014: how long a question lasts, clamped to 10..120 seconds, default 30
create function public.mp_time_per_question(settings jsonb)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(settings -> 'time_per_question') = 'number'
      then round(least(greatest((settings ->> 'time_per_question')::numeric, 10), 120))::integer
    else 30
  end;
$$;
```

Try it: `select mp_time_per_question('{"time_per_question": 500}'), mp_time_per_question('{}');` gives `120` and `30`. The comment above it notes it mirrors `effectiveTimePerQuestion()` in the Edge Functions' TypeScript, so the countdown players see matches the deadline the database enforces. Two copies of one rule must be kept in sync by hand, which is why the comment exists.

**`language plpgsql`**: a procedural language with variables, `if`, loops and exceptions.

```sql
create function example(p_room_id uuid) returns jsonb language plpgsql as $$
declare
  v_status text;                                  -- variables
begin
  select status into v_status from rooms where id = p_room_id;   -- put a query result into a variable
  if not found then                               -- FOUND: did the last statement hit a row?
    return jsonb_build_object('status', 'room_not_found');
  end if;
  perform 1 from rooms where id = p_room_id;      -- run a query, discard its result
  return jsonb_build_object('status', 'ok', 'room_status', v_status);
end;
$$;
```

The repo's convention: parameters start with `p_`, variables with `v_`, so they never collide with column names.

### `security definer` and `search_path`

Most of the app's functions are declared `security definer set search_path = public, pg_temp`.

- **`security definer`** runs the function with the permissions of its *owner* rather than the caller. That lets `service_role` call `mp_submit_answer`, which then writes to several tables, without the caller needing every grant separately. It also means a definer function is a privileged doorway, which is why 012 lets only `service_role` execute them.
- **`set search_path = public, pg_temp`** pins where unqualified names like `players` are looked up. Without it, a caller could create their own `players` table in another schema, put it first on their search path, and trick a privileged function into using it. Pinning the path is standard hardening for `security definer` functions.

### Triggers

A **trigger** runs a function automatically when rows change. From [002](../../supabase/migrations/002_flashcard_schema.sql):

```sql
create function update_updated_at_column() returns trigger as $$
begin
  new.updated_at = now();     -- NEW is the row about to be written
  return new;
end;
$$ language plpgsql;

create trigger update_user_preferences_updated_at
  before update on user_preferences
  for each row execute function update_updated_at_column();
```

Every update to `user_preferences` gets a fresh `updated_at`, whatever the app sends.

## Concept: transactions

A **transaction** groups statements so they happen **all or nothing**. Postgres transactions are *ACID*:

- **Atomic**: if any statement fails, everything is rolled back.
- **Consistent**: constraints hold at the end.
- **Isolated**: other sessions don't see half-done work.
- **Durable**: once committed, it survives a crash.

```sql
begin;
update players set total_points = total_points - 10 where id = 'a';
update players set total_points = total_points + 10 where id = 'b';
commit;     -- or rollback; to undo both
```

**A function call runs inside a single transaction.** So a whole `mp_start_game` (create the game, insert every round, open round 1, update the room, reset scores) either fully happens or doesn't happen at all. Migration 014's header: *"Any failure rolls back the whole start, so no orphan game is left."*

[`delete_player_data`](../../supabase/migrations/009_privacy_controls.sql) relies on this for privacy: it transfers rooms the player hosts to another member, clears them as a winner, deletes answers, memberships, friendships, mistakes and invitations, then the player row (which cascades to flashcards, reviews, preferences, memorization and consent). Its comment: *"One transaction: either all app records are removed or none are."* A half-deleted account would be both a privacy failure and a data-corruption bug.

## Concept: race conditions

Before 014, the Edge Functions did things like this, as separate requests:

```ts
const { data: round } = await admin.from("game_rounds").select("ended_at").eq("id", roundId).single();
if (round.ended_at === null) {
  // ...add every player's points for this round...
  await admin.from("game_rounds").update({ ended_at: new Date() }).eq("id", roundId);
}
```

Now imagine the last player's answer and a heartbeat both decide to end the round at the same moment:

```mermaid
sequenceDiagram
    participant A as Answer request
    participant DB as Database
    participant H as Heartbeat request
    A->>DB: read round: ended_at is null
    H->>DB: read round: ended_at is null
    A->>DB: add round points to scores
    H->>DB: add round points to scores (again!)
    A->>DB: set ended_at
    H->>DB: set ended_at
    Note over DB: every player got this round's points twice
```

This is a **check-then-act** race: both checked before either acted. The same shape caused other bugs the comments list: two hosts' clicks starting two games, a ninth player squeezing into an eight-player room, lifetime stats added twice (audit findings H1 and M3).

A simpler version is the **lost update** from read-modify-write:

```
A reads score = 10            B reads score = 10
A writes score = 10 + 8       B writes score = 10 + 5
final score: 15 (A's 8 points are lost)
```

Migration [004](../../supabase/migrations/004_atomic_score_rpc.sql) was the first fix for that one: `update room_players set score = score + p_delta`, a single statement that reads and writes atomically, instead of a read in JavaScript and a write in a second request.

## The three tools in migration 014

### 1. The conditional claim

```sql
-- from mp_end_round
update public.game_rounds r set ended_at = clock_timestamp()
  where r.id = p_round_id and r.started_at is not null and r.ended_at is null
  returning r.game_id, r.round_number into v_game, v_round_number;
if not found then
  return jsonb_build_object('claimed', false);
end if;
-- ...only the caller that got here adds the points...
```

The check (`ended_at is null`) and the act (`set ended_at`) are **one statement**. When two callers run it at once, Postgres makes the second wait for the first's row lock; when the first commits, the second re-checks the condition, finds `ended_at` no longer null, matches zero rows, and returns `claimed: false`. Exactly one caller proceeds. `mp_finish_game` uses the same claim on `games.ended_at`, so lifetime stats are added once.

### 2. Row locks: `select ... for update`

```sql
-- from mp_join_room
select * into v_room from public.rooms where code = upper(p_room_code) for update;
...
select count(*) into v_active from public.room_players where room_id = v_room.id and status = 'active';
if v_active >= 8 then return jsonb_build_object('status', 'room_full'); end if;
insert into public.room_players ...
```

`for update` locks the room's row until the transaction ends. A second join to the same room waits at that line until the first commits, then counts a roster that includes the first joiner. Without the lock, two joins could both count 7 and both insert, making 9.

`mp_submit_answer` locks the **round** row the same way, so the speed bonus (first correct answer gets 5+3, second 5+2, third 5+1, others 5) counts every earlier answer correctly. Its comment notes the lock is taken "before any room_players write, the same order mp_end_round uses, so the two cannot deadlock". A **deadlock** happens when A holds lock 1 and waits for lock 2 while B holds lock 2 and waits for lock 1. Always taking locks in the same order prevents it.

### 3. Atomic upserts

```sql
insert into public.verse_mistakes (player_id, verse_key, mistake_count, last_mistake_at)
  values (p_player_id, v_correct_key, 1, v_now)
  on conflict (player_id, verse_key) do update
    set mistake_count = public.verse_mistakes.mistake_count + 1, last_mistake_at = excluded.last_mistake_at;
```

Insert-or-increment in one statement (lesson 5.1). `excluded` refers to the row that failed to insert.

### Fairness rules enforced in the database

`mp_submit_answer` also enforces the game's rules with the **server's** clock (`clock_timestamp()`, the actual current time; `now()` would be the transaction's start time):

- answers to a round that isn't open are rejected (`round_not_open`),
- a second answer from the same player is rejected (`already_answered`),
- answers more than 2 seconds after the deadline are rejected (`time_up`): the deadline is checked on the server, so a modified client can't take extra time; the 2-second grace covers network delay.

`mp_advance_round` ends a round when every *live* player has answered (seen in the last 15 seconds; clients heartbeat every 5) or the time is up, and ends the game if nobody is left.

## From SQL status to HTTP response

The functions return a `jsonb` status rather than raising errors, e.g. `{"status": "room_full"}`. The Edge Functions translate these with one table, [`supabase/functions/_shared/multiplayer-rpc.ts`](../../supabase/functions/_shared/multiplayer-rpc.ts):

```ts
const FAILURES: Record<string, { status: number; error: string }> = {
  round_not_open: { status: 409, error: "This round is not open for answers" },
  already_answered: { status: 400, error: ALREADY_ANSWERED_MESSAGE },
  room_full: { status: 400, error: "Room is full (max 8 players)" },
  not_host: { status: 403, error: "Only the host can start the game" },
  ...
};
```

That file has no Deno imports, so the Node test suite checks the same mapping the Edge Functions use. Module 07 follows a full request through it.

## Scheduled jobs

Some work runs on a timer inside the database, with the **pg_cron** extension. [`supabase/operations/schedule-privacy-cleanup.sql`](../../supabase/operations/schedule-privacy-cleanup.sql) schedules `cleanup_privacy_data()` every 15 minutes (`'*/15 * * * *'` is cron syntax). That function ([010](../../supabase/migrations/010_privacy_lifecycle.sql)) deletes guests inactive for 24 hours and expires old consent and ledger records. It selects guests with `for update skip locked`: rows another transaction is busy with are skipped rather than waited for, so cleanup never blocks a guest who is resuming at that moment (and `touch_guest_player` takes the same row lock, so the two can't interleave).

## Exercises

**5.5.1** Run `simulate-game.sql` again and match each result to the code path in `mp_submit_answer`. Why did the host's second answer to round 1 return `round_not_open` instead of `already_answered`? (Hint: what did the guest's answer trigger?)

**5.5.2** Using the practice database, write a sequence that hits each of these `mp_submit_answer` statuses: `not_participant`, `round_not_found`, `already_answered`. For `already_answered`, you'll need a round that's still open after one answer (use three players).

**5.5.3** Simulate a lost update in JavaScript. In `misc/course-playground/race.mjs`, keep `let score = 10` and write `async function addPoints(n)` that reads `score`, awaits a random 0-50 ms delay, then writes `score = read + n`. Run `await Promise.all([addPoints(8), addPoints(5)])` 20 times and count how often the final score isn't 23. Then fix it the way migration 004 does (no gap between read and write) and confirm it's always 23.

**5.5.4** Draw the sequence diagram from this lesson again, but with the conditional claim from `mp_end_round`. Show where the second caller waits and why it adds nothing.

**5.5.5** Read `mp_join_room` in full. In what order does it check lobby status, capacity and previous membership? A player who already *left* the room tries to rejoin a full room: which status do they get, and why does the header comment mention that this order was kept deliberately?

**5.5.6** Why is `delete_player_data_core` revoked even from `service_role` (end of migration 010), while `delete_player_data` is granted? What does the wrapper add?

---

Next: [Checkpoint](checkpoint.md)
