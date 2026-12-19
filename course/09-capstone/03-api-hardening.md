# Project 3: Harden the API

**Size:** L · **Layers:** route handlers, a shared helper, a typed validator, a SQL function · **Prerequisites:** 2.5, 4.3, 5.5, 6.5

Three problems, one theme: the API trusts too much and says too much. Do them as three PRs.

---

## 3a. Stop leaking error details

### The problem

The repo already has the right tool. [`src/lib/public-error.ts`](../../src/lib/public-error.ts) defines `PublicError` (a message written for users) and `clientErrorMessage(error, fallback)`, which returns a `PublicError`'s message and logs anything else on the server. The flashcard routes use it.

Most other routes don't. They do this instead:

```ts
} catch (error) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Failed to start game." },
    { status: 500 });
}
```

That sends **any** error's message to the browser: a Postgres error naming a table or constraint, an upstream API's error body, or a configuration message. Where it happens (search: `git grep -n "error instanceof Error ? error.message\|err instanceof Error ? err.message" src/app/api`):

- all six multiplayer routes, e.g. [start-game L76](../../src/app/api/multiplayer/start-game/route.ts#L76), [submit-answer L39](../../src/app/api/multiplayer/submit-answer/route.ts#L39)
- the social routes, e.g. [friends L31](../../src/app/api/social/friends/route.ts#L31), [invitations L36](../../src/app/api/social/invitations/route.ts#L36), [users/search L55](../../src/app/api/social/users/search/route.ts#L55)
- the bookmarks route ([L28](../../src/app/api/auth/qf/bookmarks/route.ts#L28), [L57](../../src/app/api/auth/qf/bookmarks/route.ts#L57), [L83](../../src/app/api/auth/qf/bookmarks/route.ts#L83)), [progress L17](../../src/app/api/progress/route.ts#L17), [login L73](../../src/app/api/auth/qf/login/route.ts#L73), [callback L64](../../src/app/api/auth/callback/route.ts#L64)

Worse, some return a database error directly: [memorization/attempts L104, L138, L158](../../src/app/api/memorization/attempts/route.ts#L104) send `error.message` from Supabase, [invitations L95](../../src/app/api/social/invitations/route.ts#L95) sends `roomResponse.error.message`, and the recitation routes send `error.details` too ([chapter-recitation L30](../../src/app/api/quran/chapter-recitation/[reciterId]/[chapterNumber]/route.ts#L30)).

The worst message comes from [`invokeSupabaseEdgeFunction`](../../src/lib/multiplayer/server.ts#L13-L67). On a failed call it throws a plain `Error` whose message is the Edge Function's raw body, plus, on a 401, a hint that names `SUPABASE_SERVICE_ROLE_KEY` ([L56-L63](../../src/lib/multiplayer/server.ts#L56-L63)). The multiplayer routes pass that straight to the player.

### The twist

Some of those messages **should** reach the player: "Room is full", "Game already started", "You already answered". They come from the Edge Functions, which reply with a 4xx and a JSON `error`. If you blindly switch every route to a generic message, players lose useful feedback.

So the real fix is in `invokeSupabaseEdgeFunction`: when the function answered 4xx with a JSON `error`, throw `new PublicError(error, status, code)`; for everything else (5xx, non-JSON, network failure, config), throw a plain `Error` that stays on the server. Then every route can use `clientErrorMessage` and `clientErrorStatus` safely. Watch for one exception: a 401 from an Edge Function ("Server authorization required.", from [`_shared/server-auth.ts`](../../supabase/functions/_shared/server-auth.ts)) means the **server's** secret is wrong. That's a configuration fault, not something the player did, so it must not become a `PublicError`.

Today every one of these failures also comes back as a 500, because the plain `Error` carries no status. The Edge Functions already pick sensible codes (404 game not found, 409 time is up, 403 not a participant: see `submitAnswerReply` in [_shared/multiplayer-rpc.ts](../../supabase/functions/_shared/multiplayer-rpc.ts)). Your fix passes them through.

### What to do

1. **Test first.** With `loadWithMocks` (see [multiplayer.test.ts](../../src/lib/multiplayer/multiplayer.test.ts) for how routes are loaded with fakes), call `POST` on `submit-answer` with a fake `invokeSupabaseEdgeFunction` that throws `new Error("relation \"round_answers\" violates ...")`. Assert the response body doesn't contain `round_answers`. It fails today.
2. Change `invokeSupabaseEdgeFunction` as above. Read each Edge Function's error replies (`supabase/functions/*/index.ts` and `_shared/multiplayer-rpc.ts`) and list which are user-facing.
3. Switch every route in the list to `clientErrorMessage(error, "<fallback>")` and `clientErrorStatus(error)`.
4. For the routes that return a Supabase `error.message` directly, log it and return a fixed message.
5. Make sure nothing that used to be a 4xx with a useful message becomes a 500 with a generic one. Play a game and try joining a full room.

### Reviewer questions

1. Why is "the message is only shown in the UI" not a defence?
2. What's the difference in purpose between `clientErrorMessage` and `clientErrorStatus`? Why does a rule violation need a 4xx, not a 500?
3. Where do the server-side logs go on Vercel, and who can read them? Is it safe to log the full Supabase error there?

---

## 3b. Validate request bodies with types that can't lie

### The problem

21 route handlers call `request.json()`. Most then cast:

```ts
const body = (await request.json().catch(() => null)) as { room_id?: string } | null;
```

`as` tells TypeScript to believe you. Nothing checks it at run time. A client can send `{ "room_id": 42 }` or `{ "room_id": { "$gt": "" } }` and the code carries on with a value whose real type isn't the declared one.

[`src/lib/api-validation.ts`](../../src/lib/api-validation.ts) shows the repo moving the right way: small type guards (`isIntegerIn`, `isFsrsStateBody`) that the flashcard routes call before trusting a body. But they return `boolean`, so TypeScript still doesn't learn anything from them, and each route re-casts after checking.

### What to do

Build a tiny schema validator in `src/lib/schema.ts` (about 80 lines), where the type is **derived from** the schema so the two can't drift:

```ts
const StartGameBody = object({ room_id: uuid() });
type StartGameBody = Infer<typeof StartGameBody>;   // { room_id: string }

const parsed = StartGameBody.parse(await request.json().catch(() => null));
if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
parsed.value.room_id;   // string, checked at run time
```

You need: `string()`, `number()`, `boolean()`, `uuid()`, `literal(...)`, `optional(s)`, `array(s)`, `object({...})`, and `Infer<S>`. This is lesson 2.5's mapped and conditional types doing real work: `Infer` of an `object` schema is a mapped type over its fields, and `optional` has to make a key optional, not just its value `| undefined`.

Then:
1. Write tests for the validator itself first: good input, each kind of bad input, nested objects, and type-level tests with `// @ts-expect-error` lines that must fail to compile.
2. Replace the casts in the multiplayer and social routes with schemas.
3. Compare with [Zod](https://zod.dev), which does the same thing properly. Write in the PR whether the repo should adopt Zod instead, with the bundle-size and dependency trade-off. (Writing your own first is the point: afterwards Zod's types won't look like magic.)

### Reviewer questions

1. Why is `as` after a `boolean` type guard weaker than a guard that returns `value is T`? And why is a parse function that returns `{ ok: true, value: T }` stronger still?
2. Your `uuid()` check runs before the database sees the value. What does the database do with a malformed uuid today, and what does the user see? (Look at `malformedSubmitReply` in the submit-answer Edge Function.)
3. Should unknown extra keys be rejected or ignored? Give one argument each way.

---

## 3c. Rate limiting

### The problem

Nothing limits how often anyone can call anything. Three routes make that costly:

| Route | What each call costs |
|---|---|
| [`POST /api/multiplayer/guest-token`](../../src/app/api/multiplayer/guest-token/route.ts) | Without a guest cookie, **inserts a new row** into `players` (L16-L19). A loop without cookies creates millions of rows. |
| [`POST /api/multiplayer/start-game`](../../src/app/api/multiplayer/start-game/route.ts) | Generates questions **before** checking the caller is the host (lesson 7.3), which means several requests to the Quran Foundation API. Spamming it burns your QF API quota for everyone. |
| [`GET /api/social/users/search`](../../src/app/api/social/users/search/route.ts) | A database search per call, and a way to list users by guessing prefixes. |

### Design

A fixed-window counter in Postgres, because the app already has a database and no other shared store. (Vercel runs many instances of each function, so a counter in a JS variable is per-instance and useless.)

```sql
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (key, window_start)
);

-- Returns true when the call is allowed.
create function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_max;
end $$;
```

`insert ... on conflict do update ... returning` is one atomic statement, so two simultaneous calls can't both read the same count (lesson 5.5).

Then a helper in TS, `await rateLimit(key, { windowSeconds, max })`, that calls the RPC with the admin client and returns a 429 response with a `Retry-After` header when the limit is hit.

### Decisions

- **The key.** For signed-in or guest players, the player id. For `guest-token`, there's no player yet, so it has to be the client IP. On Vercel, read it from `x-forwarded-for` (the first address) or `x-real-ip`; Vercel sets these. Never trust them when not behind Vercel, because a client can send any header it likes.
- **Limits.** Pick numbers from real use: how often does a real player legitimately call each route? Write them down with the reasoning.
- **Failure mode.** If the rate-limit RPC itself fails, do you allow the request (fail open) or refuse it (fail closed)? Different answers for `guest-token` and `search` are reasonable.
- **Cleanup.** Old windows pile up. Add a `delete ... where window_start < now() - interval '1 day'` to the existing cleanup job, or a second cron job (see [schedule-privacy-cleanup.sql](../../supabase/operations/schedule-privacy-cleanup.sql)).
- **Grants.** Follow migration 012's pattern: `revoke all` from `public`, `anon` and `authenticated`; `grant execute` to `service_role` only.

### Also fix

Move the host check in `start-game` **before** question generation. The room is already fetched; compare `room.host_id` (add it to the `select`) with `playerId` and return 403 early. That removes most of the cost without any limiter.

### Testing

- A SQL test with `course/05-supabase/tools/db.mjs`: call `rate_limit_hit('t', 60, 3)` four times; expect `t, t, t, f`.
- A concurrency test, if you have the local stack: fire 20 calls with `Promise.all` at a limit of 10 and check exactly 10 succeed. Model it on [test-multiplayer-races-local.mjs](../../scripts/test-multiplayer-races-local.mjs), including its localhost-only guard.
- A route test with `loadWithMocks`: a fake RPC that returns `false` produces a 429 with `Retry-After`.

### Reviewer questions

1. A fixed window allows up to 2× the limit across a window boundary. Show how, and name an algorithm that doesn't (sliding window, token bucket). Is the difference worth it here?
2. Why must the counter live in the database (or another shared store) on Vercel?
3. An attacker rotates IPs. What still protects `guest-token`, and what would you add next?
4. Your limiter adds a database round trip to every limited request. Measure it locally. Is it acceptable?
