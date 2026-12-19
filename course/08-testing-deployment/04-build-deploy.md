# 8.4 Lint, types, build and deployment

Quran Arena runs in two places, and each has its own deploy:

- **Vercel** runs the Next.js app: pages, API routes, `proxy.ts`. It deploys automatically from GitHub.
- **Supabase** runs Postgres (tables, SQL functions, cron) and six Edge Functions. Nothing deploys there automatically. A person runs each step.

This lesson covers the checks you run before shipping, what the build does, how each side deploys, and the order that keeps them compatible.

```mermaid
flowchart TB
    subgraph Local["Your machine"]
        L["npm run lint"] --- T["npx tsc --noEmit"] --- U["npm test"] --- B["npm run build<br/>(needs QF env)"]
    end
    subgraph GH["GitHub"]
        PR["pull request"] --> MAIN["main"]
    end
    subgraph Vercel
        PV["Preview deploy<br/>(per push, Preview env vars)"]
        PROD["Production deploy<br/>(on merge, Production env vars)"]
    end
    subgraph Supabase["Supabase (manual)"]
        MIG["supabase db push<br/>(migrations)"]
        FN["supabase functions deploy<br/>(6 Edge Functions)"]
        SEC["supabase secrets set"]
        CRON["operations SQL<br/>(cron schedule)"]
    end
    Local --> PR
    PR --> PV
    MAIN --> PROD
    MAIN -. "operator, in order" .-> MIG & FN & SEC & CRON
    PROD --> VR["npm run verify:release"]
```

## The four local checks, and what each catches

| Check | Catches | Misses | Time |
|---|---|---|---|
| `npm run lint` (ESLint) | Rules of Hooks violations, missing effect dependencies, `<img>` instead of `next/image`, unused variables, `any`, `require` in TS | Anything about types or behaviour | ~10 s |
| `npx tsc --noEmit` | Type errors anywhere in the TS project, including files no test imports | Edge Functions (excluded in [tsconfig.json L33](../../tsconfig.json#L33)), runtime behaviour | ~6 s |
| `npm test` | What the tests assert (8.1) | Everything they don't | ~7 s |
| `npm run build` | Errors only the Next.js compiler sees: a server-only import in a client component, a page that throws while prerendering, invalid route exports | Runtime paths that aren't prerendered | ~1 min |

### Lint

[eslint.config.mjs](../../eslint.config.mjs) is short: Next.js's `core-web-vitals` rules, the TypeScript rules, and one override that allows `require()` in `.cjs` files, because CommonJS has no other way to import. On this repo `npm run lint` exits 0 with 14 warnings and no errors (checked). Warnings don't fail the command. A common team rule is "no new warnings": run `npx eslint --max-warnings 14` and the count can only go down.

`tsc` doesn't see the Edge Functions because they're Deno code: they import from URLs and use `Deno.env`, which Node's type checker doesn't know. To type-check them you'd run `deno check supabase/functions/*/index.ts`. Nothing does that today.

### Build

`next build` compiles every route and **prerenders** any page it can render without a request. [`src/app/quran/page.tsx`](../../src/app/quran/page.tsx#L6-L7) is an async server component that calls `getChapters()` and uses no cookies, headers or search params, so Next.js renders it once at build time and serves the HTML as a static file.

That has a consequence you'll hit on a fresh clone:

```
npm run build
...
Error occurred prerendering page "/quran"
QuranConfigurationError: ... QF_ENV ... QF_CLIENT_ID ... QF_CLIENT_SECRET
```

`getChapters()` needs a content-API token, the token needs the QF client credentials, and [`getQuranFoundationConfig`](../../src/lib/quran/config.ts#L180-L185) throws when they're missing. So **the build needs QF credentials**, not just the running app. Locally, put them in `.env.local` (copy [.env.example](../../.env.example)). On Vercel they must be set for every environment that builds, Preview included.

The chapter list then stays frozen at whatever the API returned during the build until the next deploy. For a list of 114 surahs that never changes, that's the right trade. To make a page render per request instead, you'd read something request-specific or export `const dynamic = "force-dynamic"`.

## Environment variables

[.env.example](../../.env.example) lists every variable. Sort them by who may see them:

| Kind | Examples | Rule |
|---|---|---|
| Public (inlined into browser JS at **build** time) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_TARGET` | Anyone can read them. Changing one needs a rebuild, not just a restart. |
| Server secrets | `QF_CLIENT_SECRET`, `QF_SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `MULTIPLAYER_SERVER_SECRET` | Never `NEXT_PUBLIC_`. Never logged. Rotate on leak. |
| Server config | `QF_ENV`, `APP_URL`, `QF_POST_LOGOUT_REDIRECT_URI`, `ENABLE_DEV_AUTH` | Per environment. Must match what's registered with Quran Foundation. |

Three of these have sharp edges:

- **`APP_URL`** builds the OAuth callback URL. It must match a redirect URI registered on the QF OAuth client, exactly. Production uses `https://www.quranarena.ca` ([privacy-operations.md](../../docs/privacy-operations.md#deployment-order)). A Vercel preview has a different URL on every push, so sign-in on previews only works if that URL is registered, which usually means previews don't support sign-in unless you set up a fixed preview domain.
- **`QF_SESSION_SECRET`** encrypts the `qf_session` cookie and signs the guest and consent JWTs (Module 06). Rotating it signs **everyone** out and clears guest identities and consent at once. Plan for it.
- **`MULTIPLAYER_SERVER_SECRET`** must be the **same value** in Vercel and in Supabase Edge secrets. The API routes send it; [`_shared/server-auth.ts` L4](../../supabase/functions/_shared/server-auth.ts#L4) checks it. If they differ, every multiplayer action fails.

Vercel keeps three sets of variables: Production, Preview and Development. An env change on Vercel takes effect only on the **next** deployment. Vercel's serverless functions run in UTC, which matters for anything that computes "today" on the server (see 8.2).

## Deploying the Next.js app (Vercel)

There's no `vercel.json` in the repo, so Vercel uses its defaults for a Next.js project: `npm install`, `next build`, serve the output.

- Every push to any branch other than `main` gets a **Preview** deployment at its own URL, built with Preview env vars, and Vercel links it on the PR.
- A merge to `main` triggers a **Production** deployment.
- If the build fails, the deployment fails and the old version keeps serving. That makes the Vercel build the **only automatic check** on this repo: it catches build errors, but it never runs lint or tests.

[next.config.ts](../../next.config.ts) has one setting, `outputFileTracingIncludes`, which you met in 7.5. Vercel bundles each API route as a separate function and includes only the files that route imports. The two dictionary files in `data/` are read with `fs` at run time, so the bundler can't see them; this setting tells it to ship them with `/api/muyassar` and `/api/hanswehr`. Remove it and those routes build fine, then fail in production with "file not found". The local build wouldn't catch that.

## Deploying the database and Edge Functions (Supabase)

### Migrations

[supabase/migrations/](../../supabase/migrations) holds 18 SQL files. The Supabase CLI applies them in **filename order** and records each version in a ledger table, so it never runs one twice:

```bash
npx supabase link --project-ref <ref>   # once
npx supabase db push                    # applies migrations not yet in the remote ledger
```

The filenames have history in them. Sorted the way the CLI sorts them:

```
001_initial_schema.sql
0021_qf_user_profile_fields.sql    <- runs BEFORE 002, because '1' < '_'
002_flashcard_schema.sql
...
006_room_player_heartbeat.sql
0071_progress_analytics.sql        <- runs BEFORE 007, same reason
007_game_invitations.sql
...
014_multiplayer_atomic_transitions.sql
016_flashcard_review_limit_default_200.sql   <- there is no 015
```

`0021` and `0071` were squeezed in after `002` and `007` already existed. On a fresh database they run in the order above, which works only because neither depends on the file it now runs ahead of. On the live database they were applied in whatever order they were added. [privacy-operations.md](../../docs/privacy-operations.md#deployment-order) step 1 warns about this: check the remote ledger before choosing CLI commands. The rule for new migrations: always use a number higher than every existing one. The CLI's default is a timestamp prefix (`supabase migration new <name>`), which avoids the problem.

Migrations go forward only. There are no "down" files. To undo one, you write a new migration that reverses it.

### Edge Functions and secrets

```bash
npx supabase secrets set MULTIPLAYER_SERVER_SECRET=<same value as Vercel>
npx supabase functions deploy create-room join-room start-game submit-answer leave-room heartbeat-room
```

The functions read only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (both provided by Supabase automatically) and `MULTIPLAYER_SERVER_SECRET` ([supabase-admin.ts L4](../../supabase/functions/_shared/supabase-admin.ts#L4), [server-auth.ts L4](../../supabase/functions/_shared/server-auth.ts#L4)). Each function bundles its own copy of `_shared/` at deploy time, so a change to a shared file needs every function that imports it redeployed.

### Cron

Scheduled cleanup isn't a migration. After enabling the `pg_cron` extension, an operator runs [schedule-privacy-cleanup.sql](../../supabase/operations/schedule-privacy-cleanup.sql) in the SQL editor. It schedules `cleanup_privacy_data()` every 15 minutes and a daily job that trims cron's own history. `cron.schedule` with an existing name updates that job, so the file is safe to run twice. [verify-privacy-release.sql](../../supabase/operations/verify-privacy-release.sql) is the read-only check afterwards.

## Order matters

Two systems deploy separately, so for a while one is new and the other is old. A change is safe only if every mix that can exist works. [privacy-operations.md](../../docs/privacy-operations.md#deployment-order) is the repo's runbook; reduced to its logic:

```mermaid
sequenceDiagram
    participant Op as Operator
    participant SB as Supabase
    participant V as Vercel
    Op->>V: set new env vars (secrets, APP_URL)
    Op->>SB: supabase secrets set (same MULTIPLAYER_SERVER_SECRET)
    Op->>SB: apply migration (additive: new tables, columns, functions)
    Note over SB,V: old app + new schema must still work
    Op->>SB: deploy Edge Functions
    Op->>V: merge, production deploy
    Note over SB,V: new app + new schema
    Op->>SB: run operations SQL (cron)
    Op->>V: npm run verify:release
    Op->>Op: manual acceptance tests
```

The general rule is **expand, then contract**. First deploy changes that add (a new column, a new function) and that old code ignores. Then deploy code that uses them. Only after no old code is running do you remove what's no longer used. Migration 009 broke this rule on purpose: guarded Edge Functions reject the old app, so the runbook asks for a maintenance window where both deploy together.

## No CI

There's no `.github/workflows/` folder. Lint, types and tests run only when someone remembers. The Vercel build catches build errors and nothing else. That's the biggest gap in the repo's process, and the easiest one to fix.

A minimal workflow runs the three fast checks on every PR:

```yaml
# .github/workflows/ci.yml
name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npx tsc --noEmit
      - run: npm test
```

`npm run build` is left out on purpose: it needs QF credentials (see above), and the Vercel preview already builds every PR. Adding the build to CI means storing those credentials as GitHub Actions secrets, which is fine for prelive credentials but worth a conscious decision. Writing and testing this workflow is part of the capstone.

## Exercises

**8.4.1** Run `npm run build` with no `.env.local`. Read the error and trace it from the page to the line that throws, naming every function in between.

**8.4.2** Add `export const dynamic = "force-dynamic";` to a **copy** of `src/app/quran/page.tsx` in your head (don't edit the file). What changes for the build, for the first visitor, and for the QF API's request count? Which would you choose and why?

**8.4.3** List every environment variable the app reads. Use `git grep -n "process.env\." src` and compare with `.env.example`. Is any variable read in code but missing from the example, or the other way round? Which ones does the browser bundle contain?

**8.4.4** A teammate adds `015_add_player_avatar.sql` that adds a column, and a new API route that writes it. Using the expand/contract rule, write the deploy steps in order. What breaks if Vercel deploys first?

**8.4.5** Delete `outputFileTracingIncludes` from a copy of `next.config.ts` in your head. Explain why `npm run build` and `npm run dev` would both still work, and what a user would see in production.

**8.4.6** Write the CI workflow above into `misc/ci.yml`, then add one more job step that fails if lint warnings go above today's count. Explain how you'd test the workflow without pushing to `main`.
