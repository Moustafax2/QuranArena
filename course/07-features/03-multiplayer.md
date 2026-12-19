# 7.3 Multiplayer end to end

Multiplayer is the most distributed feature in the app: several browsers, the Next.js server, Supabase Edge Functions and PL/pgSQL functions all take part in every round, and they disagree about the time. You've already seen pieces of it: the SQL in lesson 5.5, the server secret in 6.4, the questions in 7.2. This lesson assembles the whole thing and follows one game from lobby to final score.

## The cast

| Layer | Files | Job |
|---|---|---|
| Pages | [`src/app/play/page.tsx`](../../src/app/play/page.tsx) (lobby: create or join), [`src/app/play/[roomId]/page.tsx`](../../src/app/play/[roomId]/page.tsx) (room and game, 1,555 lines) | UI, polling, heartbeats |
| Hooks | [`useGame.ts`](../../src/lib/hooks/useGame.ts), [`useRoom.ts`](../../src/lib/hooks/useRoom.ts) | turn polled JSON into `GameState` |
| Next.js routes | `src/app/api/multiplayer/*` (8 routes) | identity (cookies), validation, call Edge Functions |
| Edge Functions | `supabase/functions/*` (6 functions) | server-secret check, call SQL |
| SQL | migration 014: `mp_join_room`, `mp_start_game`, `mp_submit_answer`, `mp_advance_round`, `mp_end_round`, `mp_finish_game` | every rule that must hold under concurrency |
| Shared rules | [`supabase/functions/_shared/room-settings.ts`](../../supabase/functions/_shared/room-settings.ts), [`multiplayer-rpc.ts`](../../supabase/functions/_shared/multiplayer-rpc.ts) | imported by Deno, Next.js **and** tests |

That last row is a neat trick: [`src/lib/multiplayer/room-settings.ts`](../../src/lib/multiplayer/room-settings.ts) is one line, `export * from "../../../supabase/functions/_shared/room-settings"`. The file has no Deno or Node imports, so both runtimes load the same constants (`MIN_TIME_PER_QUESTION = 10`, `MAX = 120`, `DEFAULT = 30`), and a comment says to keep them in step with `mp_time_per_question()` in SQL. Three runtimes, one source of truth, except for the SQL copy, which a test checks (Module 08).

## The lifecycle

```mermaid
stateDiagram-v2
    [*] --> lobby: create-room
    lobby --> lobby: join-room / leave-room
    lobby --> in_progress: start-game (host only)
    state in_progress {
        [*] --> round_open
        round_open --> round_ended: all live players answered,<br/>or deadline passed
        round_ended --> round_open: next round starts
        round_ended --> [*]: last round
    }
    in_progress --> finished: last round ended,<br/>or no live players
    finished --> [*]
```

## One request, all the way down

Take submitting an answer, since it touches every layer.

```mermaid
sequenceDiagram
    participant B as Browser (useGame)
    participant N as /api/multiplayer/submit-answer
    participant E as Edge Function submit-answer
    participant P as mp_submit_answer (SQL)
    B->>N: POST {game_id, round_id, answer_verse_key}
    N->>N: resolvePlayerId(cookies)
    N->>E: + player_id, x-quranarena-server-secret
    E->>E: requireAppServer, malformed-id check
    E->>P: rpc(...)
    P->>P: lock game, check round open, participant,<br/>deadline + 2 s grace, not answered yet
    P->>P: insert answer, points 5 + speed bonus,<br/>record mistake, mp_advance_round
    P-->>E: {status: "ok", is_correct, points, round_ended}
    E->>E: map status → HTTP (FAILURES)
    E-->>N: 200 JSON
    N-->>B: 200 JSON + cookie headers
```

Responsibilities split cleanly: Next.js knows **who** (cookies); the Edge Function knows **that the caller is our server** (secret); SQL knows **whether it's allowed and what happens** (rules, inside a transaction). Read [`mp_submit_answer` in migration 014 L205-L305](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L205-L305) again with this picture.

### Scoring

From the SQL (L277-L284): a correct answer gets 5 points plus a speed bonus of 3, 2 or 1 for the first, second and third correct answers (`(array[3, 2, 1])[v_correct_count + 1]`; Postgres arrays are 1-indexed, and indexing past the end gives null, which `coalesce` turns into 0). Wrong answers get 0 and add a row to `verse_mistakes`, which feeds the progress page's "hotspots" (lesson 7.5).

## Time: who decides when a round ends?

Three clocks are involved: the database's, the server's, and each browser's. The design rule is simple: **only the database's clock decides.**

- The round's start is `game_rounds.started_at`, set by SQL.
- The deadline is `started_at + mp_time_per_question(settings)`.
- An answer is accepted up to **2 seconds** after the deadline (L262-L265), a grace period for answers already in flight when the timer hit zero.

The browser still needs to show a countdown. If it used its own clock against `deadline_at`, a phone whose clock is 20 seconds fast would show the round ending 20 seconds early. So the state route sends `server_now` along with `deadline_at`, and [`localDeadline`](../../src/lib/multiplayer/round-client.ts#L9-L18) converts:

```ts
return clientNow + (deadline - server);
```

"The deadline is 12.4 seconds after the server's now, so it's 12.4 seconds after **my** now." Clock skew cancels out. What remains is network latency (the response took some milliseconds to arrive), which the 2-second grace absorbs.

### Rounds end on heartbeats

Nothing in the system runs on a timer on the server. Who notices that a round's deadline has passed when nobody answers? The **heartbeat**: every player's browser POSTs `/api/multiplayer/heartbeat-room` every 5 seconds ([room page L695-L697](../../src/app/play/[roomId]/page.tsx#L695-L697)). The `heartbeat-room` function updates `last_seen_at` and, if a game is running, calls `mp_advance_round` ([migration 014 L152-L201](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L152-L201)), which:

1. finds the open round;
2. computes the **live** players: active and seen in the last 15 seconds (three missed heartbeats);
3. finishes the game with no awards if nobody is live;
4. ends the round if every live player has answered, or if the deadline passed;
5. otherwise does nothing.

So a round can end up to about 5 seconds after its deadline (until the next heartbeat). And because every player heartbeats, `mp_advance_round` runs several times a second in a busy room. That's safe only because `mp_end_round` uses a **conditional claim** (`update ... where ended_at is null returning`, lesson 5.5): the first caller ends the round and awards points; every other concurrent caller's update matches zero rows and does nothing. **Idempotent, concurrent-safe operations are what make "many clients nudge the server" designs work.**

A disconnected player stops heartbeating, drops out of the live set after 15 seconds, and no longer holds up "everyone answered."

## Polling instead of realtime

Earlier versions used Supabase Realtime (the database pushes changes to browsers over a WebSocket). Migration 010/012 revoked the public grants that made that possible, because Realtime would have let any browser read any room (lesson 5.4). The app now **polls** the state route:

| Poll | Interval | Where |
|---|---|---|
| game state (`?game=`) | 1 s | [`useGame.ts` L37](../../src/lib/hooks/useGame.ts#L37) |
| room state (`?room=`) | 2 s | room page L708-L719 |
| roster (`?room=`) | 2 s | [`useRoom.ts` L19](../../src/lib/hooks/useRoom.ts#L19) |
| heartbeat | 5 s | room page L695 |

Each poll uses `setTimeout` **after** the previous request finishes (`finally { timer = setTimeout(poll, 1000) }`), not `setInterval`. With `setInterval`, a slow server would get a new request every second whether or not the last one had returned, piling up. With the "schedule the next one when this one ends" pattern, a slow server automatically gets fewer requests. The `cancelled` flag stops the loop when the component unmounts (lesson 3.3).

The [state route](../../src/app/api/multiplayer/state/route.ts) is the most-called endpoint in the app, so look at its care:

- **L8-L10**: it uses a cookie carrier even though it only reads, because a poll that lands inside the session's refresh window would otherwise refresh tokens and drop the rotated cookie (lesson 6.3).
- **L34-L42**: membership check. A non-member with a share code gets only what's needed to join; without a code, 403.
- **L59-L72**: an explicit projection of each round, omitting the correct answer until the round has ended.
- **L74-L75**: answers are only ever the caller's own (`.eq("player_id", playerId!)`).

The cost is load: a 6-player game makes about 18 to 24 requests per second, each doing 4 to 6 database queries. Fine for friends; a design choice to revisit at scale (exercise 7.3.5).

Leftovers worth noticing: the room page still has a comment `// Realtime hooks` above `useRoom` (L722), and `useGame` sends an `X-Guest-Player-Id` header ([L44](../../src/lib/hooks/useGame.ts#L44)) that the server ignores, from before guests had signed tokens (lesson 6.4). Harmless, but misleading to a new reader.

## The host

The host creates the room and is the only one who can start it. `mp_start_game` checks `host_id = p_player_id` under a row lock and returns `not_host` otherwise. If the host leaves, `reassignHostIfNeeded` ([`game-state.ts`](../../supabase/functions/_shared/game-state.ts)) gives the room to the earliest-joined remaining player, the same rule `delete_player_data` uses (lesson 6.6).

One ordering detail: the start route ([`start-game/route.ts`](../../src/app/api/multiplayer/start-game/route.ts)) **generates all the questions** (several external API calls) before the Edge Function checks that the caller is the host. Any room member can make the server do that work, only to be told `not_host` at the end. Checking cheap conditions before expensive work is a general rule (exercise 7.3.3).

## Exercises

**7.3.1** With `course/05-supabase/tools/db.mjs` and `tools/simulate-game.sql` from Module 05, add a third player who never answers. Show that the round doesn't end on "all answered" while that player is live, then update their `last_seen_at` to 20 seconds ago and call `mp_advance_round` again.

**7.3.2** A phone's clock is 30 seconds slow. The state response says `deadline_at = 12:00:30`, `server_now = 12:00:10`, and arrives when the phone thinks it's `11:59:40.3`. Compute `localDeadline` and the seconds shown. What if the response took 800 ms to arrive?

**7.3.3** Reorder the start route so a non-host is refused before questions are generated. Where should the host check live (Next.js, the Edge Function, or SQL)? Does checking in Next.js remove the need for the SQL check?

**7.3.4** Write down every way a round can end, and which component triggers each. What's the longest a round can stay open after its deadline if all players are connected? If all players' tabs are in the background (browsers throttle timers in background tabs to once a minute)?

**7.3.5** Estimate the number of database queries per second for 50 concurrent 6-player games. Propose two ways to cut it (think: combining the three polls; a version number that lets the server answer "nothing changed"; caching).

**7.3.6** Find the `FAILURES` map in `multiplayer-rpc.ts`. For each status code `mp_submit_answer` can return, write the HTTP status and message the player sees, and check that `answerStateAfterSubmit` ([round-client.ts L38-L43](../../src/lib/multiplayer/round-client.ts#L38-L43)) does the right thing for each.

---

Next: [7.4 Flashcards](04-flashcards.md)
