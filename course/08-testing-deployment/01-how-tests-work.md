# 8.1 How the test suite works

Quran Arena's tests don't use Jest or Vitest. They're plain TypeScript functions that throw when something is wrong, run by one script. That's unusual, and it makes the suite easy to understand completely, so this lesson does exactly that.

## The three commands behind `npm test`

From [`package.json`](../../package.json):

```json
"test": "tsx ./scripts/run-progress-tests.ts && node ./scripts/test-privacy.cjs && node ./scripts/test-multiplayer-privacy.cjs"
```

Three programs, joined with `&&`, so the second runs only if the first exits with code 0. Run it and you'll see about 200 `ok - ...` lines and three summary lines in about 7 seconds.

| Program | What it covers |
|---|---|
| [`scripts/run-progress-tests.ts`](../../scripts/run-progress-tests.ts) | everything under `src/**/*.test.ts`: progress, flashcards (queue, schedulers, routes, verification, simulations), session refresh, privacy gate, outbox, multiplayer, row caps |
| [`scripts/test-privacy.cjs`](../../scripts/test-privacy.cjs) | tokens, guest forgery, consent gate, OAuth callback, deletion, CSRF, `no-store`, Edge Function authorization |
| [`scripts/test-multiplayer-privacy.cjs`](../../scripts/test-multiplayer-privacy.cjs) | the state route: non-members denied, answer keys hidden, own answers only, fail closed |

## The runner

[`run-progress-tests.ts`](../../scripts/run-progress-tests.ts) imports a `run...Tests` function from each test file and calls them in order inside one `try`. If any throws, it prints the error and calls `process.exit(1)`. That non-zero exit code is what tells `&&`, a CI system or Vercel that the tests failed. **Exit codes are how programs report success to other programs.**

Each test file follows the same shape, for example [`src/lib/progress/utils.test.ts`](../../src/lib/progress/utils.test.ts):

```ts
import assert from "node:assert/strict";

function runCase(name: string, fn: () => void) {
  fn();                         // throws on failure, so the next line never runs
  console.log(`ok - ${name}`);
}

export function runUtilsTests() {
  runCase("inferStoredRoundMode preserves stored modes ...", () => {
    assert.equal(inferStoredRoundMode({ promptVerseKey: "2:255", options: null, gameMode: "trivia" }), "trivia");
    ...
  });
}
```

`node:assert/strict` is Node's built-in assertion library. `assert.equal(a, b)` uses `===`; `assert.deepEqual` compares structure; `assert.match(text, /regex/)`; `assert.rejects(promise)`; `assert.ok(value, message)`. The `/strict` variant makes `equal` and `deepEqual` strict (no `"1" == 1`).

The trade-off of no framework: no watch mode, no "run only this test" flag, no parallelism, and the first failure stops everything. The benefit: zero configuration and nothing magic.

## Six kinds of test in the repo

Reading the test files, you'll find six techniques. Knowing them lets you pick the right one for a new test.

### 1. Pure unit tests

Call a function with inputs, check the output. Possible only when the code is **pure** (no network, no clock, no storage). [`dashboard.test.ts`](../../src/lib/progress/dashboard.test.ts), [`queue.test.ts`](../../src/lib/flashcard/queue.test.ts), the scheduler tests. This is why lesson 7.5 praised `buildProgressDashboard` for being pure: it's trivially testable.

### 2. Route tests with module mocking

How do you test a route handler that imports the Supabase admin client, without a database? [`loadWithMocks` in api-routes.test.ts L13-L26](../../src/lib/flashcard/api-routes.test.ts#L13-L26):

```ts
export function loadWithMocks<T>(file: string, mocks: Record<string, unknown>): T {
  const original = moduleWithLoad._load;
  moduleWithLoad._load = function (request, parent, isMain) {
    if (request === "server-only") return {};
    if (Object.hasOwn(mocks, request)) return mocks[request];
    return original.call(this, request, parent, isMain);
  };
  try {
    delete load.cache[load.resolve(file)];
    return load(file) as T;
  } finally {
    moduleWithLoad._load = original;
  }
}
```

`Module._load` is Node's internal function that every `require` goes through. Temporarily replacing it means that while the route file loads, `require("@/lib/supabase/admin")` returns the test's fake instead of the real module. The cache entry is deleted first so the file is loaded fresh with these mocks, and the original loader is restored in `finally` even if loading throws. It's a monkey-patch of Node internals, not an official API, but it's small and it works.

The fake database is [`fakeSupabase` L39 onward](../../src/lib/flashcard/api-routes.test.ts#L39): an object with the same chainable methods as the Supabase query builder (`from().select().eq().order()`), each recording what was called. Its secret is the `then` method (L57): an object with a `then(resolve, reject)` method is a **thenable**, and `await` treats any thenable like a promise. So `await supabase.from("x").select().eq("a", 1)` works on the fake exactly as on the real client, and the test can then assert on the recorded operations: "the route filtered by `user_id` = the session's player."

### 3. Fake clocks and fake browsers

Flashcard behavior depends on time (4 AM rollover, DST) and on localStorage. [`src/lib/flashcard/verification/helpers.ts`](../../src/lib/flashcard/verification/helpers.ts) provides a seeded random generator (`Rng`, lesson 1.5), time zone control, a fake clock, a fake `localStorage` and a `fetch` stub that answers like the flashcard API. Tests then run the **real** storage and session code as a guest or a signed-in user.

### 4. Property and parity tests

Instead of a few hand-picked examples, generate thousands. [`fsrs-parity.test.ts`](../../src/lib/flashcard/verification/fsrs-parity.test.ts) checks that the app's FSRS wrapper agrees with `ts-fsrs` itself field for field over many seeded random review histories; [`queue-props.test.ts`](../../src/lib/flashcard/verification/queue-props.test.ts) checks **properties** that must hold for any input (a card is never in two queues; daily limits are never exceeded). `FLASHCARD_VERIFY_HEAVY=1 npm test` runs the larger counts. The seeded generator makes failures reproducible: the same seed gives the same "random" history.

### 5. Simulation

[`scripts/flashcard-sim.ts`](../../scripts/flashcard-sim.ts) simulates a learner over many days, with a hidden memory model deciding each answer, through the real session code, checking invariants every day. `npm test` runs a short version; the full 90-day run is a separate command.

### 6. Source-text tests

Some tests read **source files as text** and assert on them. For example, the multiplayer tests check that migration 014's SQL clamp matches the TypeScript constants ([`multiplayer.test.ts` L112](../../src/lib/multiplayer/multiplayer.test.ts#L112)), and the session tests assert that `useAuth`'s logout calls `forgetAccountSchedulerCopy()` before navigating (`session-refresh.test.ts` L429).

These are pragmatic for things that are hard to run (SQL without a database, React hooks without a DOM), but brittle: renaming a variable or reformatting a line can fail them even though behavior is unchanged, and they can pass while the behavior is broken. Treat them as tripwires, not proof.

Related: some tests apply migrations to a real in-process Postgres **if PGlite happens to be installed** ([`optional-pglite.ts`](../../src/lib/flashcard/optional-pglite.ts)), and fall back to checking the migration text otherwise. Each says which check it ran.

## Tests that need the local Supabase stack

Several scripts in `scripts/` are **not** part of `npm test` because they need Docker and the local Supabase stack (`npx supabase start`): [`test-m13-grants-local.mjs`](../../scripts/test-m13-grants-local.mjs) (anon and authenticated really have no access), [`test-multiplayer-races-local.mjs`](../../scripts/test-multiplayer-races-local.mjs) (fires concurrent answers at the real Edge Functions), [`test-m4-row-cap-local.ts`](../../scripts/test-m4-row-cap-local.ts) (real PostgREST row caps and URL limits). Their header comments are a model of safe test tooling: they read only the `*_LOCAL` environment entries, **refuse any URL that isn't 127.0.0.1 or localhost**, never print keys, and delete what they create. A test that can accidentally run against production is a production incident waiting to happen.

## What the suite doesn't catch

A passing suite proves only what it checks. Two examples you already know:

- The multiplayer privacy test checks that `correct_verse_key` is hidden during a round, with fixture rounds whose `options` are empty (`options:[]` in [`test-multiplayer-privacy.cjs`](../../scripts/test-multiplayer-privacy.cjs)). So it can't notice that real options reveal the answer (lesson 7.2). The test encodes the author's threat model, and the leak was outside it.
- No test renders a page or clicks a button. There are no browser (end-to-end) tests; UI behavior was checked by hand (see the "Browser checks" sections in `docs/flashcards-on-main-verification.md`).

And there's no CI: nothing runs `npm test` automatically on a pull request (no `.github/workflows/`). Vercel's preview build runs type checking but not the tests. Lesson 8.4's exercise fixes that.

## Exercises

**8.1.1** Run `npm test`. How many `ok` lines? Now break something on purpose: in `src/lib/multiplayer/round-client.ts`, change `secondsLeft` to use `Math.floor`. Run the tests. Which test fails, and what's the exit code (`echo $?`)? Revert.

**8.1.2** Read `fakeSupabase`'s `then` method. In `misc/course-playground/thenable.ts`, write an object with a `then` method that resolves to `42` after 100 ms, and `await` it. Then explain why `await` accepts it.

**8.1.3** Pick one source-text test (search for `readFileSync` in `src/**/*.test.ts`). Describe a change to the source that would break the behavior but still pass the test, and a harmless change that would fail it.

**8.1.4** List the six techniques and, for each, one thing in the repo that is **not** tested and could be with that technique.

---

Next: [8.2 Writing a test](02-writing-a-test.md)
