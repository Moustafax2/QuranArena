# Module 05 checkpoint answers

**1.**
```sql
select display_name from players
where quran_foundation_uid is not null
order by total_wins desc
limit 5;
```
(5.1)

**2.** `= null` compares with "unknown" and is never true, so it finds nothing. `is null` finds guests. (5.1)

**3.** (a) `unique (round_id, player_id)` on `round_answers`; (b) `check (rating between 1 and 4)` on `review_log`; (c) the foreign key `word_id references lexical_entries(word_id)`; (d) `check (player_a < player_b)` together with the primary key `(player_a, player_b)`. (5.1, 5.2)

**4.** It's already applied in production and on teammates' machines; the database won't re-run it, so the edit only affects fresh databases and the environments drift apart. Write a new migration that alters or replaces the constraint, the way 017 replaced 002's review-limit check. (5.3)

**5.** Supabase applies migrations in plain string order of file names, and `"0021"` sorts before `"002_"` because `'1'` comes before `'_'`. (5.3)

**6.** Nothing. Migration 012 revoked every table, sequence and function privilege from `anon` and `authenticated`, and RLS remains enabled with no policies as a second barrier. All access goes through the server with the service-role key. (5.4)

**7.** The app doesn't use Supabase Auth; users sign in with Quran Foundation and the app keeps its own session. Supabase never knows the user, so `auth.uid()` is always null and those policies match no rows. (5.4)

**8.** It bypasses row-level security and holds every grant, so anyone with it can read, change or delete all data. And clients can't keep secrets: anything sent to a browser can be read by its user. (5.4)

**9.** The first 1,000 rows (`max_rows`), with no error and nothing indicating truncation. That's why `fetchAllPages` exists. (5.4)

**10.** Two callers can both read `ended_at is null` before either writes, so both add the points (a check-then-act race). 014 makes the check and the write a single conditional statement, `update ... set ended_at = ... where id = ... and ended_at is null returning ...`; Postgres serialises the two updates on the row, the second matches no row, and only the claimer adds points. (5.5)

**11.** It locks the room's row until the transaction ends, so concurrent joins to that room run one at a time. Without it, two joins could both count 7 active players and both insert, exceeding the 8-player cap. (5.5)

**12.** `security definer` runs them with the owner's privileges, so `service_role` can perform multi-table transitions through one doorway (and nobody else can call them, per 012). Pinning `search_path` stops a caller from substituting their own objects (e.g. a fake `players` table) into a privileged function's lookups. (5.5)

**13.** Either every record of the player is removed, or (on any error) none is. There's never a half-deleted account with orphaned or partially kept personal data. (5.5)

Score: 11 or more, move on to Module 06. Below 10, reread the lessons named next to the ones you missed.
