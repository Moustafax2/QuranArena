# 8.3 Scripts and the data pipeline

[`scripts/`](../../scripts) has 14 files. Four run inside `npm test`. The rest are tools you run by hand: building the flashcard word list, loading it into the database, simulating months of study, checking a release, and repairing a restored database. Most can do damage if you run them carelessly, so each one has a "safe to run?" note below.

## The map

| Script | What it does | Touches | Safe to run? |
|---|---|---|---|
| [run-progress-tests.ts](../../scripts/run-progress-tests.ts) | Runs the TS test suite (8.1) | nothing outside the process | Yes |
| [test-privacy.cjs](../../scripts/test-privacy.cjs), [test-multiplayer-privacy.cjs](../../scripts/test-multiplayer-privacy.cjs) | Privacy tests, part of `npm test` | nothing | Yes |
| [test-privacy-db.cjs](../../scripts/test-privacy-db.cjs) | Runs the privacy SQL functions in PGlite (in-memory Postgres) | nothing | Yes |
| [flashcard-sim.ts](../../scripts/flashcard-sim.ts) | Simulates 90 days of study per config | writes CSVs if you pass `--out` | Yes |
| [build-lexical-db.ts](../../scripts/build-lexical-db.ts) | Builds `public/data/lexical-db.json` from the Quranic Arabic Corpus | **overwrites** that file | ⚠ Only with `--full` |
| [buckwalter-to-arabic.ts](../../scripts/buckwalter-to-arabic.ts) | A module, not a command: converts Buckwalter transliteration to Arabic script | nothing | Yes |
| [enrich-translations.ts](../../scripts/enrich-translations.ts) | Adds English word meanings to `lexical-db.json` from api.quran.com | network; rewrites the file | Yes, but slow: a few hundred requests |
| [seed-lexical.ts](../../scripts/seed-lexical.ts) | Upserts `lexical-db.json` into the `lexical_entries` table | **a database** | ⚠ Check the printed target |
| [test-m13-grants-local.mjs](../../scripts/test-m13-grants-local.mjs), [test-m4-row-cap-local.ts](../../scripts/test-m4-row-cap-local.ts), [test-multiplayer-races-local.mjs](../../scripts/test-multiplayer-races-local.mjs) | Attack and edge-case tests against the **local** Supabase stack | local DB only | Yes; they refuse other hosts |
| [verify-release.cjs](../../scripts/verify-release.cjs) | Read-only smoke checks against a deployed site | HTTP GETs | Yes |
| [privacy-admin.cjs](../../scripts/privacy-admin.cjs) | Exports or re-applies the erasure ledger after a backup restore | **production DB** | ⚠ Operator only |

## The flashcard data pipeline

The flashcard deck is built offline and shipped as a file. Here's how a line of corpus data becomes a card a player studies:

```mermaid
flowchart TD
    C["quranic-corpus-morphology-0.4.txt<br/>(public/data, ~6 MB, Buckwalter)"] -->|"build-lexical-db.ts --full<br/>parse STEM segments, convert to Arabic,<br/>group by lemma, canonicalize, dedupe"| L["public/data/lexical-db.json<br/>(~5 MB)"]
    Q["api.quran.com<br/>word_fields=translation_text"] -->|"enrich-translations.ts<br/>(rate-limited, cached per word)"| L
    L -->|"seed-lexical.ts<br/>upsert by word_id, in batches"| DB[("lexical_entries<br/>(Supabase)")]
    L -->|"fetched by the browser<br/>from /data/lexical-db.json"| APP["flashcard intake (7.4)"]
    DB --> APP
```

### build-lexical-db.ts

The core is `buildFullDatabase`. It reads the corpus file line by line, keeps only `STEM` segments (dropping prefixes like "wa-" and suffixes like pronouns), turns Buckwalter letters into Arabic with [`buckwalterToArabic`](../../scripts/buckwalter-to-arabic.ts), groups words by lemma ([L276-L283](../../scripts/build-lexical-db.ts#L276-L283)), and hands each group to the canonicalizers in [`src/lib/corpus/canonicalization.ts`](../../src/lib/corpus/canonicalization.ts) (`normalizeVerb`, `normalizeNoun`, `normalizeParticle`). Those pick one dictionary form per word, for example the past, present and imperative of a verb. `deduplicateEntries` then removes duplicates.

**Buckwalter** is a one-to-one ASCII spelling of Arabic letters: `b` is ب, `$` is ش, `*` is ذ, `E` is ع. The corpus uses it so the file is plain ASCII. Because it's one-to-one, conversion is a lookup table ([buckwalter-to-arabic.ts](../../scripts/buckwalter-to-arabic.ts)), and `getUnmappedChars` reports any character the table doesn't know, which is how you catch a corrupted line.

### ⚠ The sample-mode footgun

```bash
npm run build-lexical-db         # SAMPLE mode
npm run build-lexical-db:full    # what you almost always want
```

Without `--full`, the script doesn't stop. It writes a **3-entry** sample over the real file ([L355-L365](../../scripts/build-lexical-db.ts#L355-L365)):

```ts
if (BUILD_FULL_DATABASE) {
  database = await buildFullDatabase();
} else {
  database = sampleDatabase;          // total_entries: 3
}
writeFileSync(outputPath, JSON.stringify(database, null, 2));   // overwrites lexical-db.json
```

Run the short command by accident and the 5 MB word list becomes three words. If you then run `seed-lexical.ts`, the upsert doesn't delete anything (it's keyed on `word_id`), so the database survives, but the app's intake, which the browser loads from `/data/lexical-db.json` ([lexical-db.ts L16](../../src/lib/corpus/lexical-db.ts#L16)), is broken until you restore the file. Recover with `git checkout public/data/lexical-db.json`.

The printed warning also says "the Corpus API is currently unavailable", which is out of date: the corpus file is already in `public/data/`, so `--full` works offline.

A safer design refuses to overwrite without a flag, or writes the sample to a different path. That's a small capstone task.

### Leftover debug code

The script contains three `// #region agent log` blocks. They come from an AI coding agent's debugging session and were never removed:

- [L7-L14](../../scripts/build-lexical-db.ts#L7-L14) define `logDebug`, which appends JSON lines to `debug-58567c.log` in whatever directory you run from.
- [L217-L227](../../scripts/build-lexical-db.ts#L217-L227) send a `fetch` to `http://127.0.0.1:7928/ingest/...` for every word with root `Ew*` (عوذ). Nothing listens there, and `.catch(() => {})` hides the failure, so it does nothing visible. It's still a network call in a build script, to a port anything on your machine could open.
- [L313-L339](../../scripts/build-lexical-db.ts#L313-L339) log entries whose canonical form still holds stray characters.

None of this affects the output file. It's here because it's a pattern to recognize: when code was written with an agent, search for `#region agent log`, hard-coded localhost URLs and session ids before you merge. `git grep -n "agent log"` finds them.

### enrich-translations.ts

It walks all 114 surahs through `api.quran.com/api/v4/verses/by_chapter/{n}?words=true&word_fields=translation_text`, 50 verses per page, waiting 150 ms between requests ([L11-L14](../../scripts/enrich-translations.ts#L11-L14)). It caches each word's English by `"surah:ayah:position"` and writes the meanings into `lexical-db.json`. It uses the **public** API, not the Quran Foundation content API from lesson 7.1, so it needs no credentials.

The wait between requests is a courtesy rate limit. If you remove it, the API may start answering 429 and the script throws on the first non-OK response.

### seed-lexical.ts

The header comment ([L1-L13](../../scripts/seed-lexical.ts#L1-L13)) is a good model of how to document a dangerous script:

- It replaced an old `POST /api/admin/seed-lexical` route **that anyone on the internet could call** (audit finding M1). Moving the job from an HTTP route to a local script means the service-role key never has to sit behind a public URL.
- It loads **no** env file on its own. You must name one: `npx tsx --env-file=.env.development.local scripts/seed-lexical.ts`. That way you can't seed production by accident just because `.env.local` happens to point there.
- It prints the target and host before it writes ([L32](../../scripts/seed-lexical.ts#L32)). Read that line.
- It's idempotent: the upsert is keyed on `word_id`, so running it twice is safe.

The batching and error collection live in [`src/lib/lexical/seed.ts`](../../src/lib/lexical/seed.ts), which has its own test ([seed.test.ts](../../src/lib/lexical/seed.test.ts)). Keeping the logic in `src/` and the script thin is what makes it testable.

## flashcard-sim.ts

The simulator drives the **real** flashcard session code with a fake clock and a fake browser, as a guest (localStorage) or signed in (an in-memory server that answers like the API routes). A hidden "memory model" decides whether the simulated player remembers each card, and invariants are checked after every answer and every day. Configs cover time-zone travel, DST, switching between FSRS and Classic, and odd study hours.

```bash
npx tsx scripts/flashcard-sim.ts                 # full 90-day runs
npx tsx scripts/flashcard-sim.ts --fast          # the short versions npm test uses
npx tsx scripts/flashcard-sim.ts --out /tmp/sim  # also write per-day CSVs
```

`npm test` calls `runFastSimulations` ([L531](../../scripts/flashcard-sim.ts#L531)). The last line ([L564](../../scripts/flashcard-sim.ts#L564)) runs `main()` only when the file itself is the program, not when it's imported. That's the Node equivalent of Python's `if __name__ == "__main__":`.

Its header cites `docs/flashcard-verification-plan.md §3.5`. That file isn't in the repo; the closest documents are [docs/flashcards-on-main-verification.md](../../docs/flashcards-on-main-verification.md) and [docs/flashcards-on-main-system-verification.md](../../docs/flashcards-on-main-system-verification.md).

## The local-stack tests

Three scripts test things only a real Postgres and real Edge Functions can show: grants (migration 012), the 1,000-row cap, and concurrent multiplayer requests. They need `supabase start` (Docker), and the race test also needs `npx supabase functions serve`.

They share a set of safety rules, and the rules are worth copying into any script that talks to a database:

| Rule | Where |
|---|---|
| Refuse any URL that isn't `127.0.0.1` or `localhost` | [races L37](../../scripts/test-multiplayer-races-local.mjs#L37), [grants L46](../../scripts/test-m13-grants-local.mjs#L46), [row-cap L30](../../scripts/test-m4-row-cap-local.ts#L30) |
| Block every other outbound `fetch` | [row-cap L44](../../scripts/test-m4-row-cap-local.ts#L44) |
| Never print keys or secrets | header comments |
| Create only throwaway rows with a recognizable prefix (`mp-race-*`, `m13-throwaway`) and delete them at the end | [races header](../../scripts/test-multiplayer-races-local.mjs#L1-L20) |
| Exit 1 while the bug reproduces, 0 after the fix | headers |

The last rule makes each script a regression test for a specific audit finding: you ran it before the migration to watch it fail, and after to watch it pass. That's the same failing-first pattern as 8.2, one level up.

The race test sends "at once" requests with `Promise.all`, so they really are concurrent transactions in Postgres. It writes rows through `docker exec ... psql` ([L47-L51](../../scripts/test-multiplayer-races-local.mjs#L47-L51)) with `execFileSync`, which passes arguments as an array, so nothing is parsed by a shell.

## Operator scripts

### verify-release.cjs

Run after a deploy: `npm run verify:release -- https://www.quranarena.ca`. It checks that the four legal pages return 200, the privacy page has the right effective date and no draft banner, the consent endpoint sends `Cache-Control: no-store`, and the two server-only data files (`al-muyassar-fi-al-gharib.json`, `hanswehr.sqlite`) return 404. Lesson 7.5 explained why those files live in `data/`, not `public/`. This script is what proves it on the live site. It ends by saying what it doesn't check: sign-in, deletion, multiplayer isolation and cron still need manual testing.

### privacy-admin.cjs

For one situation: you restored the database from a backup. The backup may contain players who asked to be deleted after it was taken. The erasure ledger (player ids and deletion times, nothing else) lives outside the backup. `export-ledger` saves it; `reapply-ledger FILE --confirm-restore` deletes those players again in the restored copy.

Note the guards: a required `--confirm-restore` flag, a size cap of 10,000 entries, `flag: 'wx'` so the export never overwrites an existing file, and `mode: 0o600` so only your user can read it ([L21](../../scripts/privacy-admin.cjs#L21)). It loads env with `@next/env`, so unlike `seed-lexical.ts` it **will** pick up `.env.local`. That's acceptable here only because a trusted operator runs it on purpose.

## Exercises

**8.3.1** Without running it, list everything `npm run build-lexical-db` (no `--full`) changes on disk. Then run it, check with `git status`, and restore with `git checkout`. Did it create `debug-58567c.log`? Why or why not?

**8.3.2** Write a playground script that loads `lexical-db.json` and prints: the number of entries, the count per part of speech, and the five roots with the most entries. Use only `node:fs`.

**8.3.3** In `buckwalter-to-arabic.ts`, find what happens to a character that isn't in the map. Then write three test cases for `buckwalterToArabic`, including one with an unmapped character, and check `getUnmappedChars` reports it.

**8.3.4** Explain why `seed-lexical.ts` loads no env file by default but `privacy-admin.cjs` does. Which choice would you make for a new script that deletes rows, and why?

**8.3.5** Take the localhost check from [test-m13-grants-local.mjs L46](../../scripts/test-m13-grants-local.mjs#L46). Find a URL that a careless check like `url.includes("localhost")` would accept but this regex rejects. Then find any URL that slips past the regex but isn't your machine. (Hint: think about what `localhost` and `127.0.0.1` can resolve to, and whether the regex allows a path.)

**8.3.6** Run `npx tsx scripts/flashcard-sim.ts --fast --out /tmp/sim` and open one CSV. Pick one column and explain what it measures by finding where it's written in the script.
