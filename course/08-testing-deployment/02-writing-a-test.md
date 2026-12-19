# 8.2 Writing a test

In 8.1 you read tests. Now you write them. You'll do two worked examples, and both find real bugs in the repo:

1. **A pure function with a hidden input.** `calculateDayStreak` reads the clock and the time zone. A test that controls both shows that a player's streak resets on the night clocks change.
2. **A module with outside dependencies.** `generateQuestions` imports `server-only` and calls `fetch`. A test that replaces both shows the multiplayer answer leak from lesson 7.2.

Both examples are meant to fail. That's the point. A test you write for a bug should fail **before** the fix and pass after. If it passes on the buggy code, it doesn't test the bug.

```mermaid
flowchart LR
    A["Find a claim<br/>('streaks count consecutive days')"] --> B["Write the smallest test<br/>that would break if the claim is false"]
    B --> C{"Run it on<br/>today's code"}
    C -- "fails" --> D["Good: the bug is real<br/>and the test sees it"]
    C -- "passes" --> E["Either no bug, or the test<br/>doesn't reach it. Check which."]
    D --> F["Fix the code"]
    F --> G{"Run again"}
    G -- "passes" --> H["Add it to the suite<br/>so the bug can't come back"]
    G -- "fails" --> F
```

Work in `misc/course-playground/`. That folder is git-ignored and outside `tsconfig.json`, so nothing you do there changes the app.

---

## Example 1: a streak that breaks on DST night

### The code

[`calculateDayStreak`](../../src/lib/progress/utils.ts#L196-L225) powers the "day streak" number on the progress dashboard ([dashboard.ts L355](../../src/lib/progress/dashboard.ts#L355)):

```ts
const today = new Date();
today.setHours(0, 0, 0, 0);                 // local midnight today

const days = new Set(events.map((event) => {
  const date = new Date(event.timestamp);
  date.setHours(0, 0, 0, 0);                // local midnight of that play
  return date.getTime();
}));

let cursor = today.getTime();
// ...
while (days.has(cursor)) {
  streak += 1;
  cursor -= 86_400_000;                     // step back "one day"
}
```

Read it as a claim: "midnight yesterday is exactly 86,400,000 ms before midnight today." That's true on 363 days a year. On the day clocks change, a local day is 23 or 25 hours long. In Toronto, Sunday 1 November 2026 has 25 hours. Midnight on 2 November minus 24 hours lands at 11 PM on 1 November, not midnight. The `Set` holds midnights, so `days.has(cursor)` is false and the loop stops.

### Two hidden inputs

The function has one parameter, but its result also depends on:

- **The current time** (`new Date()` with no arguments).
- **The process time zone** (`setHours` works in local time).

A test has to control both, or it tests whatever day and place it happens to run in. That's the kind of test that passes on your laptop and fails in March.

- Time zone: set the `TZ` environment variable when you start Node (`TZ=America/Toronto npx tsx ...`). Node reads it at startup.
- Current time: replace the global `Date` with a subclass for the length of one call.

### The test

Create `misc/course-playground/streak.test.ts`:

```ts
import assert from "node:assert/strict";
import { calculateDayStreak } from "@/lib/progress/utils";
import type { ProgressEvent } from "@/lib/progress/types";

// Freeze "now": new Date() with no arguments returns a fixed time.
// new Date(something) still works normally.
function withFrozenNow<T>(iso: string, fn: () => T): T {
  const RealDate = Date;
  const fixed = new RealDate(iso).getTime();
  class FakeDate extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date> | []) {
      if (args.length === 0) super(fixed);
      else super(...(args as ConstructorParameters<typeof Date>));
    }
    static now() { return fixed; }
  }
  globalThis.Date = FakeDate as DateConstructor;
  try { return fn(); } finally { globalThis.Date = RealDate; }   // always restore
}

// Only timestamp matters to this function; the cast fills the rest of the type.
function playedAt(localTime: string): ProgressEvent {
  return { id: localTime, timestamp: localTime } as unknown as ProgressEvent;
}

function runCase(name: string, fn: () => void) { fn(); console.log(`ok - ${name}`); }

export function runStreakTests() {
  runCase("three days in a row is a streak of 3", () => {
    const events = ["2026-12-17T12:00:00", "2026-12-18T12:00:00", "2026-12-19T12:00:00"].map(playedAt);
    assert.equal(withFrozenNow("2026-12-19T20:00:00", () => calculateDayStreak(events)), 3);
  });

  runCase("no play today or yesterday is 0", () => {
    const events = [playedAt("2026-12-16T12:00:00")];
    assert.equal(withFrozenNow("2026-12-19T20:00:00", () => calculateDayStreak(events)), 0);
  });

  runCase("a streak survives the DST change (Toronto, 2026-11-01)", () => {
    const events = ["2026-10-30T12:00:00", "2026-10-31T12:00:00",
                    "2026-11-01T12:00:00", "2026-11-02T12:00:00"].map(playedAt);
    assert.equal(withFrozenNow("2026-11-02T20:00:00", () => calculateDayStreak(events)), 4);
  });
}

runStreakTests();
```

A timestamp without `Z` or an offset, like `"2026-11-02T20:00:00"`, is parsed as **local** time. That's what you want here: the test speaks in Toronto wall-clock times.

### Run it twice

```bash
TZ=America/Toronto npx tsx misc/course-playground/streak.test.ts
TZ=UTC             npx tsx misc/course-playground/streak.test.ts
```

What you'll see (checked on this repo):

```
# Toronto
ok - three days in a row is a streak of 3
ok - no play today or yesterday is 0
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
1 !== 4

# UTC
ok - three days in a row is a streak of 3
ok - no play today or yesterday is 0
ok - a streak survives the DST change (Toronto, 2026-11-01)
```

UTC has no DST, so the bug can't appear there. A player in Toronto who played four days running sees a streak of 1 on the evening of 2 November. This is why a test that depends on time should pin the time zone, and why "it passes on my machine" proves little for date code.

> **Where does it run in production?** `calculateDayStreak` runs inside `buildProgressDashboard`. If that runs on the server (Vercel functions use UTC), the bug never shows, but then "today" is the UTC day, which is wrong for a player in Toronto after 7 PM in winter. If it runs in the browser, the day is right but DST breaks it. Exercise 8.2.3 asks you to find out which.

### The fix, in words

Don't count days in milliseconds. Count them in calendar dates. The flashcard code already does this: [`studyDay` in verification/helpers.ts L101-L104](../../src/lib/flashcard/verification/helpers.ts#L101-L104) turns a local date into a day number with `Date.UTC(year, month, day)`, which has no DST. Two days are consecutive when their day numbers differ by 1. Writing that fix is part of the capstone (Module 09). This course doesn't change app code.

### The repo's own fake clock

You wrote `withFrozenNow` by hand to see how it works. The repo has a fuller version: [`withClock` in verification/helpers.ts L128](../../src/lib/flashcard/verification/helpers.ts#L128) gives you a `clock` you can `set` and `advance`, and it's what the flashcard simulation uses. In a test you add to the suite, use the shared helper.

---

## Example 2: the answer leak, as a failing test

Lesson 7.2 showed that the options' `verse_key` values give away the answer. In multiple choice the right option's key is always the verse right after the prompt (prompt `78:12`, answer `78:13`). In fill-in-the-blank the wrong options' keys contain `wrong` (`fill:wrong0:78:12`). In every verse mode the right option's key is exactly `correct_verse_key`, the value the state route holds back. Here you prove it with a test.

### What stands in the way

[`question-generator.ts`](../../src/lib/game/question-generator.ts) has two dependencies a plain test can't satisfy:

| Dependency | Problem in a test | Replacement |
|---|---|---|
| `import "server-only"` ([L1](../../src/lib/game/question-generator.ts#L1)) | The package throws when it's loaded outside a Next.js server bundle | Intercept the module load and return `{}` |
| `fetch` to the Quran API ([L574-L586](../../src/lib/game/question-generator.ts#L574-L586)) | Needs network and credentials; results change | Replace `globalThis.fetch` with a function that returns fixed verses |

The first is the same trick as [`loadWithMocks` in api-routes.test.ts L13-L26](../../src/lib/flashcard/api-routes.test.ts#L13-L26). Node's CommonJS loader sends every `require` through `Module._load`. Wrap that function and you decide what each `require` returns.

### The test

Create `misc/course-playground/answer-leak.test.ts`:

```ts
import assert from "node:assert/strict";
import Module from "node:module";

// 1. "server-only" throws outside a server bundle; make it a no-op.
const loader = Module as unknown as { _load: (r: string, p: unknown, m: boolean) => unknown };
const originalLoad = loader._load;
loader._load = function (request, parent, isMain) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, parent, isMain);
};

// 2. A fake Quran API: juz 30 starts with surah 78, verses 1-40.
const verses = Array.from({ length: 40 }, (_, i) => ({
  verse_key: `78:${i + 1}`,
  text_uthmani: `كلمة${i} ثانية${i} ثالثة${i} رابعة${i}`,
  page_number: 582,
  juz_number: 30,
}));
globalThis.fetch = (async () =>
  new Response(JSON.stringify({ verses, pagination: { total_pages: 1 } }), {
    headers: { "Content-Type": "application/json" },
  })) as typeof fetch;

export async function runAnswerLeakTests() {
  // 3. Import AFTER the mocks are in place. A static import at the top would
  //    run before step 1 (imports are hoisted) and hit the real server-only.
  const { generateQuestions } = await import("@/lib/game/question-generator");
  const questions = await generateQuestions(10, ["multiple-choice", "fill-in-blank"],
    { scope: "juz", juz_filter: [30] });

  assert.equal(questions.length, 10);
  for (const q of questions) {
    // The property the game needs: an option's id must not reveal the answer.
    assert.ok(
      !q.options.some((o) => o.verse_key === q.correct_verse_key),
      `${q.game_mode} question for ${q.prompt_verse_key}: an option id equals the answer key`
    );
  }
  console.log("ok - option ids do not reveal the answer");
}

runAnswerLeakTests().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
```

Run it:

```bash
npx tsx misc/course-playground/answer-leak.test.ts
```

It fails with a message like `multiple-choice question for 78:33: an option id equals the answer key` and exit code 1 (checked on this repo; the verse varies because questions are random).

### Three details worth understanding

**Why `await import(...)` and not `import ... from`?** Static imports are hoisted: they all run before any other line in the file. If you wrote `import { generateQuestions } from "..."` at the top, Node would load `server-only` before your `_load` patch existed. A dynamic `import()` runs when that line runs.

**Why is the assertion about ids, not about the answer itself?** The server is allowed to know the answer; the browser isn't. What the browser receives is the option list ([state route L67-L69](../../src/app/api/multiplayer/state/route.ts#L67-L69)), so the test checks the thing that crosses the wire. Picking the right property is most of the work in a security test.

**What would the fix make true?** Every option gets an opaque id (for example `"a"`, `"b"`, `"c"`, `"d"` after shuffling, or random UUIDs), and the server keeps the mapping from id to correct answer. Then the test passes no matter which option is correct. The capstone has you do this, including the change to `mp_submit_answer`, which today compares the submitted `verse_key` to `correct_verse_key`.

### The test's own weak spot

The fake API returns the same 40 verses for every request. That's fine for this property but would hide bugs that depend on real data, such as verses shorter than four words in fill-in-the-blank. A fixed fake is a choice: say in a comment what it doesn't cover.

---

## Adding a test to the suite

Playground tests don't run in `npm test`. To make one permanent:

1. Move it next to the code: `src/lib/game/question-generator.test.ts`. Tests in the repo live beside their module (see 8.1).
2. Export one `runXxxTests` function and remove the self-call at the bottom.
3. Use the shared helpers: `loadWithMocks` for module mocks, `withClock` for time.
4. **Restore every global you replace.** The suite runs all tests in one process ([run-progress-tests.ts](../../scripts/run-progress-tests.ts)). A test that leaves a fake `fetch` or `Date` behind breaks tests that run after it, and the failure shows up in the wrong place. Use `try { ... } finally { restore }`.
5. Import it in [scripts/run-progress-tests.ts](../../scripts/run-progress-tests.ts) and call it inside `main()`, with `await` if it's async. Order matters only if tests share state, which they shouldn't.
6. Commit the test **with** the fix. A test that fails on `main` makes `npm test` red for everyone.

For a test that has to fail until a fix lands, some teams mark it "expected to fail". This runner has no such feature; keep it in a branch until the fix is ready.

---

## What makes a good test here

- **One claim per case**, named in plain words. `ok - a streak survives the DST change` tells you what broke without opening the file.
- **Control the hidden inputs**: clock, time zone, randomness (the flashcard tests use a seeded [`Rng`](../../src/lib/flashcard/verification/helpers.ts#L13)), network, environment variables.
- **Assert the property, not the implementation.** "Option ids don't reveal the answer" survives a rewrite of the generator; "the third option's key is `fill:wrong2:...`" doesn't.
- **Check the test can fail.** Break the code on purpose (or run it on the buggy version) and watch it go red. A test you've never seen fail might not be running at all.

---

## Exercises

**8.2.1** Add a fourth case to `streak.test.ts` for the spring change (Toronto, Sunday 8 March 2026, a 23-hour day). Predict the result before you run it. Hint: midnight on 9 March minus 24 hours is 11 PM on 7 March... or is it? Work it out on paper first.

**8.2.2** Run the DST case with `TZ=Europe/London`, `TZ=Asia/Riyadh` and `TZ=Australia/Sydney`. Which fail, and on which dates would you need to move the test so it fails in each? (Saudi Arabia has no DST.)

**8.2.3** Find where `buildProgressDashboard` runs: server, browser, or both. Follow the imports from the progress page. Then explain which of the two problems (DST, or "today" in UTC) a real player hits.

**8.2.4** Write `calculateDayStreakFixed` in the playground using calendar day numbers, and make all your cases pass in every time zone from 8.2.2. Don't edit `src/`.

**8.2.5** Suppose someone "fixes" the leak by giving only the correct option a random id and leaves the wrong ones as `fill:wrong0:78:12`. Does your test pass? Explain why the game still leaks the answer (look at the wrong ids in [question-generator.ts L353](../../src/lib/game/question-generator.ts#L353) and [L406](../../src/lib/game/question-generator.ts#L406)). Then write a stronger assertion that fails on that half-fix: for example, the ids of one question's options must all have the same shape, and none may contain `wrong` or the prompt's verse key.

**8.2.6** Remove the `server-only` mock from `answer-leak.test.ts` and run it. Read the error. Then put the mock back but change the dynamic import to a static one at the top of the file. Read that error too, and explain both in one sentence each.
