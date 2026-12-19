# Project 2: Dates, scripts and repo hygiene

**Size:** M · **Layers:** pure TS, Node scripts, GitHub Actions, dead code · **Prerequisites:** 1.5, 8.2, 8.3, 8.4

Four small jobs that each teach one habit. Do them as four PRs or one PR with four commits.

---

## 2a. Fix the DST streak bug

### The problem

[`calculateDayStreak`](../../src/lib/progress/utils.ts#L196-L225) steps back one day with `cursor -= 86_400_000`. On a 23- or 25-hour day that misses midnight, and the streak resets. Your test from lesson 8.2 fails in `TZ=America/Toronto` and passes in `TZ=UTC`.

It runs in the browser: [`ProgressPageClient.tsx` L393](../../src/app/progress/ProgressPageClient.tsx#L393) calls `buildProgressDashboard`, which calls it. So real players in any DST zone see it, twice a year.

### The repo already has the right answer

[`calculateStreak` in flashcard/stats.ts L11-L28](../../src/lib/flashcard/stats.ts#L11-L28) solves the same problem correctly:

```ts
export function calculateStreak(reviews: ReviewLogEntry[], now: Date = new Date()): number {
  ...
  cursor.setDate(cursor.getDate() - 1);   // calendar step, not 24 hours
```

Two differences matter:
1. **It takes `now` as a parameter** with a default. Tests pass a date instead of faking the global `Date`. That's dependency injection in its smallest form.
2. **It steps with `setDate(getDate() - 1)`**, which moves one calendar day in local time, whatever its length.

It also uses the 4 AM day boundary from the review queue, which the progress dashboard doesn't. Decide whether the dashboard should: a player who plays at 1 AM probably thinks of it as "last night".

### What to do

1. Move your 8.2 streak test into `src/lib/progress/utils.test.ts` (it already exists; add cases to it). Pass `now` instead of faking `Date` once the function accepts it.
2. Change `calculateDayStreak` to take `now: Date = new Date()` and step by calendar day.
3. Update the caller in `dashboard.ts` only if it needs to pass `now` (for example, if `buildProgressDashboard` already has a `now`).
4. Run the test under at least `TZ=America/Toronto`, `TZ=Australia/Sydney` and `TZ=UTC`. Consider adding a line to `package.json` that runs the suite under a DST zone, so CI catches this class of bug for good.

### Reviewer questions

1. Why is two copies of "streak" logic a problem, and should they be merged into one function? What would merging cost?
2. `new Date("2026-11-02T12:00:00")` and `new Date("2026-11-02T12:00:00Z")` mean different instants. Which do the event timestamps in the database use, and does it matter here?
3. Is there any other `86_400_000` or `24 * 60 * 60 * 1000` in `src/` that has the same bug? (`git grep -n "86_400_000\|86400000\|24 \* 60 \* 60"`.) Check each one.

---

## 2b. Make `build-lexical-db` safe

### The problem

`npm run build-lexical-db` (no `:full`) overwrites `public/data/lexical-db.json` with a 3-entry sample ([L355-L365](../../scripts/build-lexical-db.ts#L355-L365)). And the script still contains an AI agent's debug code: a log file writer ([L7-L14](../../scripts/build-lexical-db.ts#L7-L14)), a `fetch` to `127.0.0.1:7928` ([L217-L227](../../scripts/build-lexical-db.ts#L217-L227)) and another log block ([L313-L339](../../scripts/build-lexical-db.ts#L313-L339)). Lesson 8.3 covers both.

### What to do

1. Remove all three `#region agent log` blocks and the unused `appendFileSync` import. Check the output is byte-for-byte identical before and after: run `--full` on `main`, save a copy, run it on your branch, `cmp` the two files. (The `generated_at` timestamp will differ; compare with that field removed, using `node -e` or `jq 'del(.generated_at)'`.)
2. Make sample mode harmless. Options: refuse to run without `--full` or `--sample`; or write the sample to `public/data/lexical-db.sample.json`. Pick one.
3. Update the out-of-date "Corpus API is currently unavailable" message.
4. Make the `build-lexical-db` npm script do the safe thing.

### Reviewer questions

1. How did you prove the output didn't change? Why does `generated_at` make a naive `cmp` fail, and what does that teach about reproducible builds?
2. Why is a `fetch` to localhost in a build script a risk even when nothing is listening?

---

## 2c. Add CI

Write `.github/workflows/ci.yml` from lesson 8.4: checkout, setup Node 22 with npm cache, `npm ci`, lint, `tsc --noEmit`, `npm test`. Then:

- Add a step that runs the test suite a second time with `TZ=America/Toronto` (it's 7 seconds).
- Add `--max-warnings` with today's count so lint warnings can't grow.
- Open a PR and watch it run. Then push a commit that breaks a test, watch it go red, and revert it.

Decide whether to add `npm run build`. It needs QF credentials as GitHub Actions secrets (`QF_ENV`, `QF_CLIENT_ID`, `QF_CLIENT_SECRET`). Write the trade-off in the PR.

### Reviewer questions

1. A PR from a fork can't read repository secrets. What happens to a build step that needs them, and how do teams handle it?
2. Why `npm ci` and not `npm install` in CI?

---

## 2d. Remove dead code

These files have no importer anywhere in `src/` or `scripts/` (checked by resolving every `import`, `require` and `@/` path in both folders):

| File | What it was | Note |
|---|---|---|
| [src/app/api/game/question/route.ts](../../src/app/api/game/question/route.ts) | An old single-question API | Nothing calls `/api/game/question` |
| [supabase/functions/_shared/question-generator.ts](../../supabase/functions/_shared/question-generator.ts) | A Deno copy of the generator | Questions are generated in Next.js now |
| [src/lib/supabase/server.ts](../../src/lib/supabase/server.ts) | A cookie-based Supabase client with the **anon** key | Would fail anyway: migration 012 revoked anon's grants |
| [src/lib/supabase/client.ts](../../src/lib/supabase/client.ts) | A browser Supabase client with the anon key | Same problem; once both go, `@supabase/ssr` is unused |
| [src/lib/flashcard/demo-helper.ts](../../src/lib/flashcard/demo-helper.ts) | Adds five demo cards | |
| [src/lib/corpus/api-client.ts](../../src/lib/corpus/api-client.ts) | A client for the Quranic Arabic Corpus API | The build script reads the downloaded file instead |
| [src/lib/hooks/useVerseAudioFiles.ts](../../src/lib/hooks/useVerseAudioFiles.ts) | A hook with a module-level cache | Superseded by `useVerseAudioPlayer` |
| [src/components/ui/Skeleton.tsx](../../src/components/ui/Skeleton.tsx) | A loading placeholder | |

### What to do

1. **Verify each one yourself** before deleting. A search can miss dynamic imports (`import(\`./${name}\`)`), string references in config, or a route that's called by URL from outside the repo (a mobile app, a cron job, Quran.com's integration). For each API route, ask: could anything outside this repo call it?
2. Delete in one commit per file (or group), so any one can be reverted alone.
3. Run all four gates after each.
4. Check whether each deletion leaves a dependency unused. Once both Supabase client files are gone, nothing imports `@supabase/ssr`: remove it from `package.json` with `npm uninstall @supabase/ssr` and check the `package-lock.json` diff.

### Reviewer questions

1. Why is dead code a cost even though it never runs? Give one example from this list where it could mislead a future developer.
2. `supabase/server.ts` uses the anon key. Explain why it would fail at run time today, using what you learned about migration 012.
3. How would you find dead **exports** (functions inside a live file that nothing uses)? Try `npx knip` or `npx ts-prune` in the playground and evaluate the results: how many are real?
