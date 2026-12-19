# Final exam

Twenty questions that cut across the whole repo. Answer each in writing, without notes, then check against [final-exam-answers.md](final-exam-answers.md). A good answer names the file, explains the mechanism, and says what would break if it were done differently.

If you can answer 18 of 20 well, you've met the course's bar.

## Languages

**1.** `quran/auth.ts` keeps a token cache **and** an in-flight promise. Write the sequence of events when 10 requests arrive at once with an empty cache, with and without the in-flight promise. Which JavaScript feature makes the shared promise safe without a lock?

**2.** Why does `[...arr].sort(() => Math.random() - 0.5)` produce a biased order, while Fisher-Yates doesn't? Make the bias concrete for the trivia data: if `shuffle` had been the biased one, what would happen to the trivia answer leak's 45%?

**3.** Write the TypeScript type `Infer<S>` for a schema object `object({ a: string(), b: optional(number()) })` so it produces `{ a: string; b?: number }`. Which TS features do you need, and why isn't `{ a: string; b: number | undefined }` the same type?

**4.** `loadWithMocks` patches `Module._load`. Why does this work for code compiled from `import` statements, and what would stop it working if the project switched to native ES modules?

## React and Next.js

**5.** The multiplayer polls use `setTimeout` after each response instead of `setInterval`. Describe what the effect cleanup in `useRoom` must do, and what bug appears if `cancelled` is removed.

**6.** For each, say where it runs (server at build, server per request, browser) and why: `src/app/quran/page.tsx`, `src/app/api/multiplayer/state/route.ts`, `src/proxy.ts`, `ProgressPageClient.tsx`, `src/lib/api/verses.ts`.

**7.** Why does `npm run dev` serve `/api/hanswehr` fine while a production deploy without `outputFileTracingIncludes` returns an error? Use the words "file tracing" and "function bundle".

## Data

**8.** Migration 012 revoked the anon and authenticated grants. Explain why that made Row Level Security policies irrelevant to the app's security, and what the app relies on instead.

**9.** In `mp_submit_answer`, what does `for update` on the round row prevent? Write the interleaving of two correct answers arriving together without it, and show the wrong points that result.

**10.** PostgREST returns at most 1,000 rows. Where would the progress dashboard silently lose data without `fetchAllPages`, and why does `fetchInChunks` exist separately?

**11.** On a fresh database, why does `0071_progress_analytics.sql` run before `007_game_invitations.sql`, and what would have to be true of the two files for that to break the database?

## Security and privacy

**12.** Trace a sign-in from the button to the encrypted cookie. Name every check that stops an attacker: `state`, `nonce`, PKCE, the redirect URI, and where each is verified.

**13.** A user signs out on their phone. Their laptop still has a valid `qf_session` cookie. Does the laptop stay signed in? Now the same user uses "Disconnect" in privacy controls on the phone instead. What changes, and why? Name the database column and the line that checks it.

**14.** `server-auth.ts` hashes both secrets with SHA-256 before comparing them with XOR. What attack does the comparison defend against, and why hash first?

**15.** Why does the invitations code answer 404 rather than 403 when a player asks for an invitation that isn't theirs?

**16.** List the routes where a raw error message reaches the browser, the worst example, and the one-function change that fixes most of them.

## Features and systems

**17.** Nothing on the server runs on a timer, yet rounds end on time. Explain the whole mechanism: deadlines, the 2-second grace, heartbeats, `mp_advance_round`, and why it's safe for many clients to call it at once.

**18.** A guest studies flashcards for a week, then signs in. Walk through what happens to their local cards, step by step, and how the code makes a retried upload safe.

**19.** The memorization outbox and the multiplayer submit both deal with "the request might have failed, or might have succeeded and the reply was lost". Compare how each makes a retry safe.

**20.** You're asked to deploy the answer-leak fix (capstone project 1). Write the deploy order and, for each step, what's running on each side and why that mix still works.
