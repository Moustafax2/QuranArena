# Module 07 checkpoint answers

**1.** The reader uses **client credentials**: the app's own permission, token cached in server memory per scope. Bookmarks use the **authorization code flow with PKCE**: the user's permission (with the `bookmark` scope), token in the user's encrypted session cookie. (7.1)

**2.** The content API needs the app's client-credentials token and client secret, which must never reach the browser. The route also validates the params and lets Next.js cache the response. (7.1)

**3.** Advantage: all pages download at once, so total time is about one request, not N. Consequence: if any page fails the whole call rejects (acceptable, because partial Quran text would be wrong), and it sends N requests to the upstream at once. (7.1)

**4.** Sort algorithms assume a consistent comparator; a random one gives a distribution that depends on the engine's sort, and items tend to stay near their original positions (item 0 ends up first about 32% of the time for 5 items instead of 20%). The generator uses Fisher-Yates (`shuffle` in question-generator.ts); the trivia picker still uses the biased version. (7.2)

**5.** The options' `verse_key`s are sent during the round. In multiple choice, the correct key is the prompt's next verse (same chapter, verse + 1). In fill-in-the-blank and word-meaning, the wrong options' keys contain `wrong`. Fix: send opaque option ids, keep the mapping server-side, and compare ids in `mp_submit_answer`. (7.2)

**6.** Heartbeats: every live player posts every 5 seconds, and the heartbeat function calls `mp_advance_round`, which ends the round if everyone live has answered or the deadline passed. It's safe because `mp_end_round` claims the round with `update ... where ended_at is null returning`; only the first caller awards points, the rest change nothing. (7.3)

**7.** The client never compares the deadline with its own clock directly. `localDeadline` computes `clientNow + (deadline_at - server_now)`, so the offset between clocks cancels out. (7.3)

**8.** The next request starts only after the previous one finishes, so a slow server gets fewer requests instead of a pile-up; and the `cancelled` flag stops the chain on unmount. (7.3)

**9.** It falls back only on a plain 401 (a guest). If the 401 carries `code: "SESSION_EXPIRED"` (the request had a session cookie the server can't use), or a session already expired earlier in this page view, it throws. Falling back would write an account's study into this browser, splitting the user's data. (7.4)

**10.** Client-generated ids plus idempotent writes: reviews insert with `onConflict: "id", ignoreDuplicates: true`; attempts upsert on `(player_id, client_attempt_id)`. (7.4, 7.5)

**11.** `ts-fsrs` adds exact 24-hour multiples. Across a DST change that's an hour off local wall-clock time, which with the 4 AM rollover can move the card to the wrong study day. Adding calendar days keeps it N study days later. (7.4)

**12.** A 403 would confirm that the invitation id exists; 404 reveals nothing to someone probing ids. (7.5)

**13.** Vercel ships only the files each route statically imports. Files opened at runtime by path aren't detected by the tracer, so without `outputFileTracingIncludes` the deployed route can't find them. (7.5)
