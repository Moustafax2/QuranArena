# Module 08 checkpoint answers

**1.** `tsx ./scripts/run-progress-tests.ts`, `node ./scripts/test-privacy.cjs` and `node ./scripts/test-multiplayer-privacy.cjs`. The `.cjs` files are CommonJS so they can use `require` and patch `Module._load` directly. They load the TS code under test through `tsx`'s register hook themselves, so the entry file doesn't need to be TypeScript. The commands are joined with `&&`, so a failure in one stops the next.

**2.** A case throws: `node:assert/strict` throws an `AssertionError`, or the code under test throws. `runCase` only prints `ok - name` after `fn()` returns. Cases are called one after another inside `main()`'s `try`, so the first throw jumps to `catch`, which prints the error and calls `process.exit(1)`. There's no per-test isolation, which is why one failure hides any failures after it.

**3.** Node's CommonJS loader sends every `require(request)` through `Module._load`. `loadWithMocks` swaps that function for one that returns the mock object when `request` matches a key in `mocks` (and `{}` for `server-only`), then calls the original for everything else, and restores it in `finally`. Node caches modules after their first load, so if the route was already loaded with the real dependencies, `require` would return the cached copy and the mocks would never be used. Deleting the cache entry forces a fresh load that goes through the patched loader.

**4.** It steps back one day by subtracting 86,400,000 ms from local midnight. On a DST change day a local day is 23 or 25 hours, so the subtraction lands at 11 PM or 1 AM instead of midnight, the `Set` of midnights doesn't contain it, and the loop stops early. UTC has no DST, so the bug can't appear there. The function reads the current time and the process time zone even though neither is a parameter; a test that controls only one gives a different answer depending on when and where it runs.

**5.** Static imports are hoisted and run before any other statement in the module, so the generator (and its `import "server-only"`) would load before the `Module._load` patch and before `fetch` is replaced. `await import()` runs at that line, after both mocks are set.

**6.** Restoring the real `fetch`. The suite runs every test in one process, so a replaced global stays replaced for every later test. Save the original and put it back in a `finally` block.

**7.** It writes the 3-entry sample database over `public/data/lexical-db.json`, so the browser's flashcard intake loads three words. Recover with `git checkout public/data/lexical-db.json`, or rebuild with `npm run build-lexical-db:full`. The database isn't harmed unless you also seed, and even then the upsert only updates those three rows.

**8.** Any three of: refuse any URL that isn't `127.0.0.1`/`localhost` (prevents running attack tests against production); block all other outbound `fetch` (prevents an accidental call to a real service); never print keys (keeps secrets out of terminal logs and screenshots); create only throwaway rows with a recognizable prefix and delete them (prevents polluting real data and makes leftovers easy to find); exit 1 while the bug reproduces (makes the script a regression check).

**9.** `/quran` is an async server component with no request-specific input, so Next.js prerenders it during the build. Rendering calls `getChapters()`, which needs a content-API token, which needs `QF_ENV`, `QF_CLIENT_ID` and `QF_CLIENT_SECRET`; `getQuranFoundationConfig` throws `QuranConfigurationError` when they're missing.

**10.** Every multiplayer action that goes through an Edge Function fails: creating, joining, starting, answering, leaving and heartbeats. The API routes send the secret and [`supabase/functions/_shared/server-auth.ts`](../../supabase/functions/_shared/server-auth.ts) compares it with `Deno.env.get("MULTIPLAYER_SERVER_SECRET")` and rejects a mismatch.

**11.** The CLI applies migrations in filename order, and `'1'` sorts before `'_'`, so `0071_...` comes before `007_...` (and `0021_` before `002_`). New migrations should always get a prefix higher than every existing one; `supabase migration new` uses a timestamp, which guarantees that.

**12.** First deploy changes that only add things old code ignores, then deploy code that uses them, and remove old things only once no old code runs. For a new column: (1) migration adds the column as nullable or with a default; (2) deploy Edge Functions if they touch it; (3) deploy the app that writes it; (4) later, if needed, a second migration adds `NOT NULL` or drops what's obsolete. If the app went first, its writes would fail with "column does not exist" until the migration ran.

**13.** Only the Vercel preview build runs automatically; it catches build errors. Lint, `tsc` and `npm test` never run unless someone runs them. The workflow leaves out the build because it needs QF credentials as GitHub secrets, and Vercel already builds every PR.

**14.** The two files are read with `fs` at run time, not imported, so Vercel's file tracing can't tell the routes need them. Locally, `next dev` and `next start` run from the repo folder, where `data/` exists, so everything works. Only on Vercel, where each route is a separate function bundle containing only traced files, does the read fail. Catches: a post-deploy smoke test that calls `/api/hanswehr` and `/api/muyassar` and expects 200 (an addition to `verify-release.cjs`), or checking the `.nft.json` trace files that `next build` writes beside each route under `.next/server/app/api/` for the data file names.
