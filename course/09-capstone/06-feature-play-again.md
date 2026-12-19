# Project 6: Build a feature: "Play again"

**Size:** XL · **Layers:** migration, PL/pgSQL, API route (and maybe an Edge Function), polling, React, tests, deploy · **Prerequisites:** all of 05, 07.3, 08

The other projects fix things. This one adds something, the way you would on a real team: from a one-line request to a merged, deployed feature.

> **The request:** "When a multiplayer game ends, the host should be able to start another round with the same people, without everyone making a new room and re-sharing a code."

## Today's behaviour

When the last round ends, [`mp_advance_round` sets the room to `finished`](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L84). From there, nothing can move it back:

- [`mp_start_game`](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L311-L364) refuses any room whose status isn't `lobby` (it returns `already_started`).
- `join-room` refuses rooms that aren't in the lobby, so nobody new can come in either.
- The game-over screen ([page.tsx L1236](../../src/app/play/[roomId]/page.tsx#L1236)) has no action that leads to another game.

So "play again" means: move a `finished` room back to `lobby`, safely, and make every player's screen follow.

## Design questions to answer first

Write a design note that answers these before you write code. Each one has a trap.

**1. Who may reopen, and when?**
Only the host, and only when the room is `finished`. What if the host left during the game? Options: nobody can reopen; the earliest-joined active player becomes host; any active player can. Pick one and say what the SQL does in that case. Read [`reassignHostIfNeeded` in _shared/game-state.ts](../../supabase/functions/_shared/game-state.ts#L46) first: the app may already hand the host role to someone else when the host leaves.

**2. What happens to players?**
`room_players` has `status` `active` or `left`. Players who left mid-game: do they come back automatically? (Probably not: they left.) Scores: [`mp_start_game` already resets scores to 0](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L360), so reopening doesn't need to. Check that's true and say so.

**3. What do the polling clients see?**
This is the hard part. Each client finds its game through the room poll: the state route returns the room's **latest** game ([state/route.ts L43-L47](../../src/app/api/multiplayer/state/route.ts#L43-L47)), and the page stores that id whenever the response has one ([page.tsx L713](../../src/app/play/[roomId]/page.tsx#L713)). After you reopen the room, the latest game is still the finished one, so every client keeps showing the game-over screen. You need a rule like "when the room is in the lobby, the room poll returns no current game", and the page must clear `gameId` when that happens. Find every place the page decides between lobby, game and game-over (start at [L944](../../src/app/play/[roomId]/page.tsx#L944)).

**4. Races.**
Two hosts can't exist, but the host can double-click, and a heartbeat can call `mp_advance_round` at the same moment. Lock the room row (`select ... for update`) like `mp_start_game` does, and make reopening an already-`lobby` room a harmless no-op that returns a status, not an error. Lesson 5.5 covers why.

**5. Edge Function or direct RPC?**
Every multiplayer write today goes Next.js route → Edge Function → SQL function. But `start-game` already reads `rooms` directly from Next.js with the admin client, and the `mp_*` functions are granted to `service_role`, which Next.js has. Options:
- A new `reopen-room` Edge Function plus a Next.js route: consistent with the other five actions, but one more thing to deploy.
- A Next.js route that calls `admin.rpc("mp_reopen_room", ...)` directly: fewer moving parts, but breaks the pattern.

Pick one and justify it. "Consistency" and "fewer deploy steps" are both good reasons; say which you value here.

**6. Invitations and the share code.**
Should the room code still work for new players after reopening? (It will, once the room is `lobby` again and `join-room` sees that.) Do old pending invitations for that room become valid again? Read [`social/invitations.ts`](../../src/lib/social/invitations.ts) to find out what an invitation checks.

## Build plan

```mermaid
sequenceDiagram
    participant H as Host browser
    participant P as Other player
    participant R as POST /api/multiplayer/reopen-room
    participant DB as Postgres
    H->>R: { room_id }
    R->>R: resolvePlayerId (caller), validate body
    R->>DB: mp_reopen_room(room_id, caller)
    DB->>DB: lock room row, check host + status
    DB-->>R: { status: "reopened" } or "not_host" / "not_finished"
    R-->>H: 200 / 403 / 409
    loop every 2 s
        P->>R: GET /api/multiplayer/state?room=...
        R-->>P: room.status = "lobby", game = null
    end
    P->>P: clear gameId, show lobby
```

1. **Migration `0NN_mp_reopen_room.sql`** (next free number above every existing file). A `security definer` function with `set search_path`, returning `jsonb` statuses like the others in 014. Follow 014's grants: `revoke all` from `public, anon, authenticated`; `grant execute` to `service_role`.
2. **SQL tests first** with `course/05-supabase/tools/db.mjs`: create a room, play it to `finished` with [`tools/simulate-game.sql`](../05-supabase/tools/simulate-game.sql) as a model, then check: non-host gets `not_host`; host gets `reopened` and the room is `lobby`; a second call is a no-op; `mp_start_game` works again afterwards; scores are 0 after the new start.
3. **Route** `src/app/api/multiplayer/reopen-room/route.ts`: same shape as its siblings (cookie carrier, `resolvePlayerId`, validated body, `clientErrorMessage` from project 3a). Map SQL statuses to HTTP codes.
4. **Route test** with `loadWithMocks` and `fakeSupabase`: 401 without a player, 400 on a bad body, and each status mapped to the right code.
5. **State route:** when `room.status` is `lobby` and no `game` param was given, return `game: null`. Make sure this doesn't break the game-over screen for a room that's still `finished`.
6. **Play page:** a "Play again" button on the game-over screen for the host, a "Waiting for the host" line for everyone else, and logic that clears `gameId` when the room poll says lobby with no game. Keep the post-game review reachable for the previous game, or decide explicitly that it goes away.
7. **Manual test with two browsers** (one normal, one private window as a guest): finish a game, reopen, start again, finish again. Then try: host leaves before reopening; a third player joins by code after reopening; double-click the button.

## Deploy order

1. Migration (adds a function; old app never calls it).
2. Edge Function, if you chose one.
3. App.

The state-route change ships with the app. Think about one mixed case: a player whose browser still runs the old page when the host reopens the room. What do they see, and is it acceptable until they reload?

## Acceptance criteria

- [ ] Host can play again from the game-over screen; all active players land in the lobby within one poll.
- [ ] Non-hosts can't reopen (403), and reopening a non-finished room does nothing harmful (409 or a no-op).
- [ ] A double-click or a concurrent heartbeat can't corrupt the room.
- [ ] The second game scores from zero and its review works; the first game's data is untouched.
- [ ] SQL tests, route tests, and all four gates pass.
- [ ] The design note answers all six questions.

## Reviewer questions

1. Show the exact interleaving your row lock prevents.
2. Why does the state route's "latest game" query need to change, and could you have solved it on the client alone? What would be worse about that?
3. Your function is `security definer`. What does `set search_path = public, pg_temp` protect against?
4. A guest's identity expires after 24 idle hours (lesson 6.6). What happens if the host is a guest whose cookie expired between games?
5. If you had to add "rematch with new settings", what in your design would change and what would stay?
6. What did you learn about the codebase from this project that no lesson told you?
