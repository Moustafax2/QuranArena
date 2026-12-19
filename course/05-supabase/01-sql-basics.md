# 5.1 SQL from zero

## Concept: a relational database

A relational database stores data in **tables**. A table has named, typed **columns**, and holds **rows**. If you've used a spreadsheet: a table is a sheet, a column is a column with a fixed type, a row is a row.

The `players` table, simplified:

| id (uuid) | display_name (text) | quran_foundation_uid (text) | total_points (int) |
|---|---|---|---|
| `28ac...` | Moustafa | `qf-1` | 120 |
| `276b...` | Player | *null* | 15 |

What makes it *relational* is that tables refer to each other by id. A `room_players` row says "player `28ac...` is in room `91fe...`". You combine tables with **joins**.

You talk to it in **SQL** (Structured Query Language). SQL is *declarative*: you describe the result you want, and the database works out how to get it.

Start the practice database now (see the module README) and type along. First, add some data:

```sql
insert into players (display_name, quran_foundation_uid, total_points)
values ('Moustafa', 'qf-1', 120), ('Aisha', 'qf-2', 300), ('Player', null, 15)
returning id, display_name;
```

## Concept: reading with `SELECT`

```sql
select display_name, total_points from players;                 -- some columns, all rows
select * from players;                                          -- every column
select display_name from players where total_points > 100;      -- filter rows
select display_name from players where quran_foundation_uid is null;   -- NULL needs IS / IS NOT
select display_name, total_points from players order by total_points desc limit 2;  -- top 2
select count(*) from players;                                   -- how many rows
```

The clauses always come in this order: `SELECT ... FROM ... WHERE ... GROUP BY ... HAVING ... ORDER BY ... LIMIT`.

**`NULL` means "no value"** and behaves unusually: `null = null` is not true (it's `null`), so you must write `is null` / `is not null`. In the `players` table, a `null` `quran_foundation_uid` marks a **guest** (no Quran.com account). Migration 010 even indexes that: `where quran_foundation_uid is null`.

Useful operators: `=`, `<>` (not equal), `<`, `>=`, `and`, `or`, `not`, `in ('a', 'b')`, `between 1 and 4`, `like 'Al-%'` (pattern), `ilike` (case-insensitive like).

## Concept: changing data

```sql
insert into players (display_name) values ('Yusuf');              -- other columns get defaults
update players set total_points = total_points + 10 where display_name = 'Yusuf';
delete from players where display_name = 'Yusuf';
```

⚠ **An `update` or `delete` without `where` affects every row.** There's no undo. In production this is how databases get wiped.

`returning` (a Postgres feature) gives back the rows you just changed, which saves a second query. The multiplayer functions use it constantly.

### Upsert: insert or update

```sql
insert into verse_mistakes (player_id, verse_key, mistake_count)
values ((select id from players where display_name = 'Moustafa'), '2:255', 1)
on conflict (player_id, verse_key)
do update set mistake_count = verse_mistakes.mistake_count + 1;
```

Run it twice and check `select * from verse_mistakes;`. The first run inserts; the second hits the unique key `(player_id, verse_key)` and increments instead. This exact pattern records a player's weak verses in [`014_multiplayer_atomic_transitions.sql`](../../supabase/migrations/014_multiplayer_atomic_transitions.sql) (search for `on conflict (player_id, verse_key)`). It's atomic: two simultaneous mistakes can't both read "1" and both write "2".

## Concept: data types

The types you'll see in the migrations:

| Type | Holds | Example column |
|---|---|---|
| `uuid` | a random 128-bit id like `28acef25-ce9f-...` | every `id` |
| `text` | a string of any length | `display_name` |
| `char(6)` | exactly 6 characters | `rooms.code` |
| `int` / `integer` | whole number | `score` |
| `boolean` | true/false | `is_correct` |
| `timestamptz` | a moment in time, with time zone | `created_at`, `ended_at` |
| `jsonb` | a JSON document, stored in binary form | `rooms.settings`, `user_flashcards.fsrs_state` |

`timestamptz` stores an absolute instant (internally UTC). Always prefer it to `timestamp` (no zone), which is ambiguous.

**`jsonb`** lets a column hold structured data without fixed columns. Quran Arena uses it for room settings and flashcard scheduler state. Read from it with `->` (gives jsonb) and `->>` (gives text):

```sql
select '{"num_rounds": 10, "time_per_question": 30}'::jsonb ->> 'time_per_question';   -- '30'
```

`mp_time_per_question` in migration 014 reads room settings exactly like this. The trade-off: the database can't enforce the shape of jsonb the way it enforces columns, so the app must validate it (that's what `isFsrsStateBody` in `api-validation.ts` is for, Module 02).

## Concept: keys and constraints

**Constraints** are rules the database enforces on every write. They're your last line of defence: even buggy code can't store invalid data.

```sql
create table round_answers (
  id uuid primary key default gen_random_uuid(),               -- unique id, generated automatically
  round_id uuid not null references game_rounds(id) on delete cascade,   -- must point to a real round
  player_id uuid not null references players(id),
  is_correct boolean not null,                                  -- must be present
  points_awarded int not null default 0,
  unique (round_id, player_id)                                  -- one answer per player per round
);
```

| Constraint | Guarantees |
|---|---|
| `primary key` | each row has a unique, non-null identifier |
| `not null` | the column always has a value |
| `default ...` | the value used when an insert doesn't give one |
| `unique (...)` | no two rows share these values |
| `references t(col)` (**foreign key**) | the value exists in the other table |
| `on delete cascade` | deleting the referenced row deletes this one too |
| `check (...)` | any condition: `check (rating between 1 and 4)` |

Try breaking them:

```sql
insert into round_answers (round_id, player_id, is_correct)
values (gen_random_uuid(), gen_random_uuid(), true);
-- ERROR: violates foreign key constraint: that round doesn't exist

insert into players (display_name) values (null);
-- ERROR: null value in column "display_name" violates not-null constraint
```

That `unique (round_id, player_id)` means even if a bug or a double-click sent the same answer twice, the second insert fails. The app layer checks too, but the database guarantees it.

## Concept: joins

A **join** combines rows from two tables where a condition matches.

```sql
-- set up: a room hosted by Moustafa, with Aisha in it
insert into rooms (code, host_id, game_mode)
values ('ABC123', (select id from players where display_name = 'Moustafa'), 'multiple-choice');
insert into room_players (room_id, player_id)
select r.id, p.id from rooms r, players p where r.code = 'ABC123' and p.display_name in ('Moustafa', 'Aisha');

-- who's in room ABC123?
select p.display_name, rp.score, rp.joined_at
from room_players rp
join players p on p.id = rp.player_id
join rooms r on r.id = rp.room_id
where r.code = 'ABC123';
```

`rp`, `p`, `r` are **aliases** (short names). `join ... on ...` keeps only pairs of rows where the condition is true (an *inner join*). A **`left join`** keeps every row from the left table even with no match, filling the right side with `null`; `simulate-game.sql` uses one to show a game's winner, which is `null` until the game ends.

```mermaid
erDiagram
    players ||--o{ room_players : "is in"
    rooms ||--o{ room_players : "has"
    players ||--o{ rooms : "hosts"
```

## Concept: grouping and aggregates

**Aggregate functions** summarise many rows: `count(*)`, `sum(x)`, `avg(x)`, `min(x)`, `max(x)`. `group by` computes them per group.

```sql
-- how many players per room, and the top score in each
select r.code, count(*) as players, max(rp.score) as top_score
from room_players rp join rooms r on r.id = rp.room_id
group by r.code;
```

`having` filters groups (after grouping), where `where` filters rows (before): `... group by r.code having count(*) >= 2`.

Compare with `buildCoverageBuckets` in `src/lib/progress/utils.ts` (lesson 1.2): it groups events by juz and computes counts and averages in JavaScript. The same could be done in SQL. Choosing where to compute is a real design decision; Module 07 looks at why the progress dashboard does it in the app.

## Concept: indexes

Without an index, `where user_id = '...'` has to scan every row. An **index** is a sorted lookup structure (like a book's index) that finds matching rows quickly. Primary keys and unique constraints get one automatically; others are created explicitly:

```sql
create index idx_review_log_timestamp on review_log(user_id, timestamp desc);
```

This one serves "this user's most recent reviews", which the flashcard stats page needs. A **partial index** covers only some rows: `create index idx_rooms_lobby on rooms(status) where status = 'lobby';` (migration 001) indexes only open lobbies.

`explain` shows how Postgres plans a query, and whether it uses an index:

```sql
explain select * from user_flashcards where user_id = '00000000-0000-0000-0000-000000000000' and status = 'IN_BANK';
-- Index Scan using idx_user_flashcards_status on user_flashcards ...
```

Indexes cost space and slow down writes slightly, so you add them for queries you actually run.

## Exercises

Use the practice database for all of these. Write your queries in `misc/course-notes.md`.

**5.1.1** Insert five players (two guests, three with a `quran_foundation_uid`) with different `total_points`. Write queries for: all guests; the top three by points; the average points of non-guests; the number of guests.

**5.1.2** Try to insert a `room` with `game_mode = 'chess'`, with a `code` of 7 characters, and with a `host_id` that doesn't exist. Read each error and name the constraint that caught it. Then find each constraint in the migrations (the game-mode check was changed twice; which migration has the current version?).

**5.1.3** Create a room with three players in it. Write a join that lists each player's name with their room code, and a grouped query that counts players per room.

**5.1.4** Run `node course/05-supabase/tools/db.mjs course/05-supabase/tools/simulate-game.sql` and read the [script](tools/simulate-game.sql) alongside the output. Then write your own query that lists, for each round, how many players answered correctly.

**5.1.5** Explain the difference between `delete from players where id = '...'` and `delete from players`. Then find out what happens to that player's `user_flashcards` and `review_log` rows when a player is deleted, by reading the foreign keys in [`002_flashcard_schema.sql`](../../supabase/migrations/002_flashcard_schema.sql). Test it.

---

Next: [5.2 The Quran Arena data model](02-data-model.md)
