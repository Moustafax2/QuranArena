# Module 08 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** `npm test` runs three commands. Name them and say why two of them are `.cjs` files run with plain `node` instead of `tsx`.

**2.** The test runner has no `describe`, `it` or `expect`. How does a test report failure, and why does one failing case stop the rest of the suite?

**3.** How does `loadWithMocks` replace a module such as `@/lib/supabase/server` inside a route handler, and why does it delete the route file from `require.cache` first?

**4.** `calculateDayStreak` passes every test when `TZ=UTC` and fails one in `TZ=America/Toronto`. Explain the bug, and why a test for date code should pin both the clock and the time zone.

**5.** In the answer-leak test, why must `generateQuestions` be loaded with `await import(...)` instead of a static `import` at the top of the file?

**6.** You write a test that replaces `globalThis.fetch` and add it to `run-progress-tests.ts`. A flashcard test that runs later starts failing with a strange network error. What did you forget?

**7.** What happens if you run `npm run build-lexical-db` without `:full`, and how do you recover?

**8.** Give three safety rules the local-stack test scripts follow, and explain what each prevents.

**9.** Why does `npm run build` fail on a fresh clone with no `.env.local`, when the build doesn't serve any requests?

**10.** `MULTIPLAYER_SERVER_SECRET` is set in Vercel but someone types a different value into Supabase Edge secrets. What do players see, and which file decides it?

**11.** Migration `0071_progress_analytics.sql` runs before `007_game_invitations.sql` on a fresh database. Why, and what's the rule for naming new migrations?

**12.** What does "expand, then contract" mean for a change that touches both the database and the Next.js app? Give the order of steps for adding a column the app writes.

**13.** The repo has no CI. Name what currently runs automatically on a PR, what doesn't, and why the suggested workflow leaves out `npm run build`.

**14. (Advanced)** `outputFileTracingIncludes` lists two data files. Explain why removing it breaks production but neither `npm run dev` nor `npm run build` would warn you, and describe a check that would catch it before users do.
