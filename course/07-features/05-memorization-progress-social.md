# 7.5 Memorization, progress, friends and dictionaries

The remaining features are smaller, but each one shows a pattern worth owning: an **outbox** for writes that must survive bad networks, a **read model** that merges several data sources, **relationship** data with ordering constraints, and **read-only files bundled with the server**.

## Memorization tester: the outbox pattern

The tester ([`src/app/train/memorization-tester/MemorizationTester.tsx`](../../src/app/train/memorization-tester/MemorizationTester.tsx)) shows a verse or a page with part hidden, the user recites from memory, then rates themselves (0, 1 or 2). Questions come from [`/api/memorization/question`](../../src/app/api/memorization/question/route.ts), which pulls verses from the public Quran API. Each rating is an **attempt**, saved to `memorization_attempts`.

The interesting part is what happens when saving fails: on a phone on the subway, say. Losing a practice record is bad; showing an error and making the user redo the recitation is worse. So [`src/lib/memorization/storage.ts`](../../src/lib/memorization/storage.ts) uses an **outbox**:

```mermaid
flowchart LR
    A["user rates an attempt"] --> B["POST /api/memorization/attempts"]
    B -->|ok| C["done"]
    B -->|"offline, 5xx, 408, 429"| D["outbox in localStorage<br/>tagged with player id"]
    B -->|"other 4xx"| E["dropped: the server<br/>will never accept it"]
    D -->|"next page load"| F["flush: send batch"]
    F -->|"batch fails"| G["send one by one<br/>(a few per load)"]
    F -->|ok| C
```

The rules, from the comments at L28-L48 and L322-L333:

- **Each attempt has a `client_attempt_id`** (a UUID made in the browser), and the server upserts on `(player_id, client_attempt_id)` ([attempts route](../../src/app/api/memorization/attempts/route.ts), `onConflict: "player_id,client_attempt_id"`). If a save succeeded but the response was lost, resending it is harmless. **Idempotency keys** are the foundation of every safe retry system.
- **Each entry is tagged with the player** signed in when it was made, and is only ever uploaded for, or shown to, that player. Otherwise, on a shared computer, one person's queued attempts could be uploaded into the next person's account (audit M7).
- **Retryable vs permanent** failures: [`isRetryableStatus` L391-L393](../../src/lib/memorization/storage.ts#L391-L393) is the same classification as token refresh in lesson 6.3 (5xx, 408, 429 retry; other 4xx are final).
- **Poison entries**: one malformed entry mustn't block the rest forever. Entries past an age cap, or that keep failing while others succeed, are dropped. A failure only "counts" if another entry got through in the same flush, so a full outage doesn't burn through every entry's tries.
- **It's learning data for privacy purposes**: the guest expiry, export, withdrawal and deletion (lesson 6.6) all cover the outbox key.

This is a small version of how offline-first apps and message queues work everywhere.

## Progress: a read model over several sources

The progress page ([`src/app/progress/ProgressPageClient.tsx`](../../src/app/progress/ProgressPageClient.tsx)) shows streaks, coverage by surah and juz, accuracy by game mode and "hotspot" verses you keep getting wrong. Its data comes from three places:

| Source | From | Code |
|---|---|---|
| Multiplayer answers and mistakes | `round_answers`, `game_rounds`, `verse_mistakes` | [`play-server.ts` `getPlayerPlayProgress` L168-L223](../../src/lib/progress/play-server.ts#L168-L223), via `/api/progress` |
| Flashcard reviews | the flashcard storage layer (server or device) | lesson 7.4 |
| Memorization attempts | memorization storage, including the outbox | above |

[`buildProgressDashboard`](../../src/lib/progress/dashboard.ts#L256) is a **pure function**: it takes all three as plain data and returns the dashboard. No fetching, no React, no dates from `new Date()` hidden inside. That's why it has its own unit tests ([`dashboard.test.ts`](../../src/lib/progress/dashboard.test.ts)): give it inputs, check outputs. Separating "get the data" from "compute the view" is the most useful structural habit in this repo.

`getPlayerPlayProgress` shows two Supabase limits you met in lesson 5.4:

- `fetchAllPages` for answers, because one request stops at 1,000 rows.
- `fetchInChunks` for rounds (L203-L207): `.in("id", ids)` puts every id in the URL, and a URL with 1,000 UUIDs is refused with **414 URI Too Long**. Chunks of 100 ([`IN_CHUNK_SIZE`](../../src/lib/supabase/paging.ts#L9)) keep each URL short. The comment says this used to leave the history empty.

It also runs its three independent queries with `Promise.all` and throws on any error, "so a failure is never shown as an empty play history" (L171-L172). Showing "no data" when the real answer is "couldn't load" is a classic bug that misleads users.

## Friends and invitations

Friendships are between **signed-in** players, identified to each other by their Quran.com user id (`sub`). The `friends` table (lesson 5.2) stores each pair once, with `check (player_a < player_b)`. The code enforces the same ordering before every query with [`normalizeFriendPair`](../../src/lib/social/friends.ts#L37-L41):

```ts
return playerA < playerB ? { player_a: playerA, player_b: playerB } : { player_a: playerB, player_b: playerA };
```

So "is X friends with Y?" is one lookup on the primary key, whichever side asks. `requested_by` records who asked; `status` is `pending` or `accepted`.

[`requestLocalFriend` L254-L296](../../src/lib/social/friends.ts#L254-L296) is a **check-then-act** sequence: read the existing row, decide, then insert. If X and Y click "add friend" on each other at the same moment, both reads see nothing and both insert; the primary key rejects the second, and its raw database error message (`duplicate key value violates unique constraint ...`) is thrown to the route. The database kept the data correct (lesson 5.1: constraints are the last line of defense); the user experience didn't (exercise 7.5.3).

Search ([`searchLocalPlayers`](../../src/lib/social/friends.ts#L195)) strips `%`, `_` and `,` from the query before an `ilike`, as you saw in lesson 1.5, and excludes guests (`not("quran_foundation_uid", "is", null)`).

**Game invitations** let a host invite friends into a room. [`createGameInvitations`](../../src/lib/social/invitations.ts#L73) upserts on `(room_id, invitee_qf_user_id)` so re-inviting doesn't duplicate. Accepting ([`invitations/[id]/accept/route.ts`](../../src/app/api/social/invitations/[id]/accept/route.ts)) shows a good authorization habit at L31-L33: if the invitation belongs to someone else, the answer is **404 "Invitation not found"**, not 403 "Forbidden." A 403 would confirm the invitation id exists; a 404 reveals nothing. Then it re-checks the room is still in the lobby and joins through the same `join-room` Edge Function as a share code, so all join rules live in one place (`mp_join_room`).

## Dictionaries: files bundled with the server

The flashcard review screen can show a word's entry from two Arabic dictionaries:

- **Hans Wehr** via [`/api/hanswehr`](../../src/app/api/hanswehr/route.ts), from `data/hanswehr.sqlite`
- **Al-Muyassar fi al-Gharib** via `/api/muyassar`, from `data/al-muyassar-fi-al-gharib.json`

Hans Wehr is a SQLite database opened **read-only** with `better-sqlite3` and cached in a module variable (L5-L13), so it's opened once per server instance. The query uses a **prepared statement with a placeholder**:

```ts
const stmt = database.prepare("SELECT word, definition FROM DICTIONARY WHERE word = ? LIMIT 1");
stmt.get(candidate);
```

The `?` is filled in by the database driver as a value, never spliced into the SQL text, so a "root" like `' OR 1=1 --` is just a string that matches nothing. This is the textbook defense against SQL injection, and the one place in the repo where you see raw SQL written from TypeScript.

Before querying, [`buildCandidates` L15-L50](../../src/app/api/hanswehr/route.ts#L15-L50) generates spelling variants, because the corpus and the dictionary write roots differently: diacritics removed, hamza forms (أ إ آ ٱ) folded to plain alef, weak final letters (ي ى و) tried interchangeably, a doubled final letter collapsed, and ص tried as س. Each variant is tried in order until one matches. Domain knowledge encoded as data transformations.

Why does [`next.config.ts`](../../next.config.ts) list these two files under `outputFileTracingIncludes`? When Vercel builds the app, it traces which files each route imports and ships only those to the serverless function. A file opened at runtime with `path.join(process.cwd(), "data", ...)` isn't an import, so the tracer can't see it, and the route would fail in production with "file not found" while working perfectly in development. The config tells the tracer to include them. You'll see more of this in Module 08.

## Exercises

**7.5.1** In the browser, go offline in DevTools (Network → Offline), rate three memorization attempts, then look in localStorage for the outbox entries. Go back online and reload. Watch the requests. What makes the second send safe if the first actually reached the server?

**7.5.2** Write a unit test (Module 08 shows how) for `buildProgressDashboard` with one flashcard review and one play event on the same day. What should the streak be? What if they're on consecutive days in Toronto but the same UTC day?

**7.5.3** Make `requestLocalFriend` safe under the simultaneous-request race without leaking the database message. Two approaches: catch the unique-violation error code (`23505`) and re-read; or do the whole thing in one SQL function. Which would you choose, and why?

**7.5.4** Try `/api/hanswehr?root=' OR 1=1 --` and `/api/hanswehr?root=ك ت ب`. Explain both results.

**7.5.5** Remove `outputFileTracingIncludes` in a scratch branch and run `npm run build`. Look in `.next/server/app/api/hanswehr/` for a trace file (`*.nft.json`) and check whether the SQLite file is listed, before and after. A build needs Quran Foundation credentials in `.env.local` (`QF_ENV`, `QF_CLIENT_ID`, `QF_CLIENT_SECRET`) because `/quran` is prerendered; see [8.4](../08-testing-deployment/04-build-deploy.md#build).

**7.5.6** The memorization question route loops `while (true)` over pages until `page >= total_pages`. When could that loop run far longer than expected? Rewrite it with an explicit upper bound, as `getUserBookmarks` does.

---

Next: [Checkpoint](checkpoint.md)
