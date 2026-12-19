# Quran Arena: Learn the Stack by Learning the Repo

This course teaches the technologies Quran Arena is built with (JavaScript, TypeScript, React, Next.js, Supabase/PostgreSQL) and, at the same time, walks through this repository until you can explain every part of it: the reader, the games, flashcards, multiplayer, sign-in, security and privacy.

It assumes beginner JavaScript, HTML and CSS and nothing else. Every concept is introduced from zero, then shown in real Quran Arena code.

## How to use this course

1. **Open the repo in VS Code** and read the lessons in the Markdown preview (`Ctrl+Shift+V`, or `Cmd+Shift+V` on Mac). Links like [`src/lib/settle.ts#L13`](../src/lib/settle.ts#L13) open the file at that line. On GitHub the same links work too.
2. **Do every exercise.** Reading alone won't stick. Most exercises ask you to read a file and answer a question, run something, or make a small change and watch what breaks. Write your answers in a notebook or in `misc/course-notes.md` (the `misc/` folder is git-ignored, so nothing you write there gets committed).
3. **Throw-away code goes in `misc/course-playground/`.** That folder is ignored by git and excluded from the TypeScript build, so experiments there can't break the app.
4. **When you change real app code in an exercise, undo it afterwards** with `git restore <file>` (or `git stash`). Exercises that say *"break it on purpose"* are meant to be reverted.
5. **Take the checkpoint at the end of each module** before moving on. Answers are in a separate file in the same folder. If you score below about 70%, reread the lessons you missed.
6. **Use Claude Code as a tutor.** Open it beside the lesson and ask "explain line 42 of this file", "why is this `async`?", or "check my answer to exercise 3". Ask it to explain, not to do the exercise for you.

### Conventions in the lessons

- **Concept** sections explain an idea in general.
- **In Quran Arena** sections show where the idea lives in this repo, with links.
- **Exercise** blocks are things to do. Exercises marked ⚠ change real files: revert them afterwards.
- Code blocks labelled `// from src/...` are copied from the repo. The repo may change after the course was written, so if a line number is off by a few lines, search the file for the snippet.

## Suggested schedule (about 7 weeks, 2 to 3 hours a day)

| Week | Modules |
|------|---------|
| 1 | 00 Orientation, 01 JavaScript, 02 TypeScript |
| 2 | 03 React, 04 Next.js |
| 3 | 05 Supabase and SQL, 06 Auth, security and privacy, then the advanced lessons 1.5 and 2.5 |
| 4 | 07 Feature deep dives, 08 Testing and deployment |
| 5 to 7 | 09 Capstone: six projects, one to four days each, then the final exam |

Weeks 1 to 4 teach you to read the repo; weeks 5 to 7 make you change it, which is where most of the skill comes from. Go faster or slower as you like. Modules 01 to 04 are the foundation; don't skip them even if they feel slow. Lessons 1.5 and 2.5 are the advanced layer of JavaScript and TypeScript; they lean on code from Modules 05 and 06, so they fit best in week 3.

## The big picture

This is the whole system in one diagram. By the end of the course you should be able to explain every box and arrow.

```mermaid
flowchart LR
    subgraph Browser["Your browser"]
        UI["React components<br/>(src/components, src/app/**/page.tsx)"]
        LS[("localStorage<br/>guest data, settings")]
    end

    subgraph Vercel["Next.js server (hosted on Vercel)"]
        Proxy["proxy.ts<br/>origin + consent checks"]
        Pages["Server components<br/>(pages rendered on the server)"]
        API["API routes<br/>(src/app/api/**/route.ts)"]
        Lib["src/lib/**<br/>business logic"]
    end

    subgraph Supabase["Supabase"]
        DB[("PostgreSQL<br/>players, rooms, games,<br/>flashcards, privacy...")]
        Edge["Edge Functions<br/>(supabase/functions/*)<br/>multiplayer game logic"]
    end

    QF["Quran Foundation<br/>OAuth sign-in + user API<br/>(bookmarks)"]
    QAPI["Quran content API<br/>verses, chapters, audio"]

    UI -- "fetch('/api/...')" --> Proxy --> API
    UI <--> LS
    Pages --> Lib
    API --> Lib
    Lib -- "service-role key" --> DB
    Lib -- "secret header" --> Edge --> DB
    Lib --> QAPI
    Lib <--> QF
```

## Full outline

Status: ✅ written

### [00 Orientation](00-orientation/README.md) ✅
Set up the project, run it, and get a map of the repo before learning any syntax.
- What each top-level folder is for
- How a page load and a button click travel through the system
- Running the app and the tests locally

### [01 Modern JavaScript](01-javascript/README.md) ✅
The JavaScript the repo actually uses, which is a lot more than a beginner course covers.
1. [Values, variables and functions](01-javascript/01-values-and-functions.md): `const`/`let`, arrow functions, template literals, truthiness, `??` and `?.`, closures
2. [Objects and arrays](01-javascript/02-objects-and-arrays.md): destructuring, spread, `map`/`filter`/`reduce`, `Map` and `Set`, immutable updates
3. [Asynchronous JavaScript](01-javascript/03-async.md): the event loop, Promises, `async`/`await`, `fetch`, `Promise.all`, timers and polling
4. [Modules, errors and classes](01-javascript/04-modules-errors-classes.md): `import`/`export`, `try`/`catch`, custom error classes, JSON
5. [Deeper JavaScript](01-javascript/05-deeper-javascript.md) (advanced): regular expressions, `this` and prototypes, iterators and generators, microtask order, dates and time zones, numbers
- [Checkpoint](01-javascript/checkpoint.md)

### [02 TypeScript](02-typescript/README.md) ✅
Types as a tool for reading code, not just a hurdle for writing it.
1. [Basic types, interfaces and type aliases](02-typescript/01-basic-types.md)
2. [Unions, narrowing and type guards](02-typescript/02-unions-and-narrowing.md): how `api-validation.ts` checks untrusted input
3. [Generics and utility types](02-typescript/03-generics-and-utility-types.md): `Promise<T>`, `Record`, `Partial`, `Pick`, `Omit`
4. [The TypeScript toolchain](02-typescript/04-toolchain.md): `tsconfig.json`, the `@/` path alias, `tsc`, `tsx`, ESLint
5. [Advanced types](02-typescript/05-advanced-types.md) (advanced): `keyof`, indexed access, mapped and conditional types, `infer`, template literal types, `satisfies`, branded types
- [Checkpoint](02-typescript/checkpoint.md)

### [03 React](03-react/README.md) ✅
UI as a function of state, through the app's real components and hooks.
1. [Components, JSX and props](03-react/01-components-jsx-props.md): `SurahCard`, `Button`, `children`, composition
2. [State and events](03-react/02-state-and-events.md): `useState`, updater functions, controlled inputs, lifting state up (the `/play` page)
3. [Effects and refs](03-react/03-effects-and-refs.md): `useEffect`, cleanup, race conditions, `AbortController`, debouncing, `useRef`
4. [Context and custom hooks](03-react/04-context-and-custom-hooks.md): `useAuth`, `VersePlayerContext`, `providers.tsx`, `useMemo`/`useCallback`
5. [Rendering, performance and styling](03-react/05-rendering-performance-styling.md): conditional rendering, keys, re-renders, Tailwind CSS, accessibility
- [Checkpoint](03-react/checkpoint.md)

### [04 Next.js](04-nextjs/README.md) ✅
The framework around React: routing, where code runs, caching, and the backend.
1. [Routing and the App Router](04-nextjs/01-routing.md): folders as URLs, special files, dynamic segments, navigation
2. [Server and client components](04-nextjs/02-server-and-client-components.md): the `"use client"` boundary, hydration, `server-only`, `NEXT_PUBLIC_` variables
3. [Data fetching, caching, loading and errors](04-nextjs/03-data-fetching-and-caching.md): async server components, `revalidate`, static vs dynamic, `loading.tsx`, `error.tsx`
4. [Route handlers: the backend](04-nextjs/04-route-handlers.md): HTTP basics, the API map, the anatomy of a route, the cookie carrier
5. [proxy.ts, configuration and the build](04-nextjs/05-proxy-config-build.md): origin and consent checks, `next.config.ts`, env files, Vercel
- [Checkpoint](04-nextjs/checkpoint.md)

### [05 Supabase, PostgreSQL and SQL](05-supabase/README.md) ✅
SQL from zero on the real schema, then how the database stays correct and locked down. Includes a no-Docker practice database built from the real migrations.
1. [SQL from zero](05-supabase/01-sql-basics.md): SELECT, INSERT/UPDATE/DELETE, upserts, types, constraints, joins, aggregates, indexes
2. [The Quran Arena data model](05-supabase/02-data-model.md): every table, with an ER diagram and the design patterns behind it
3. [Migrations: the schema's history](05-supabase/03-migrations.md): append-only rules, reading 001 to 017, ordering quirks, the Supabase CLI
4. [Supabase: keys, roles, grants and RLS](05-supabase/04-supabase-security.md): why migration 012 locked the public API out, supabase-js, the 1,000-row cap
5. [Functions, transactions and race conditions](05-supabase/05-functions-transactions.md): PL/pgSQL, `security definer`, row locks and claims in migration 014, pg_cron
- [Checkpoint](05-supabase/checkpoint.md)

### [06 Auth, security and privacy](06-auth-security/README.md) ✅
Who is calling, what they may do, and what the app keeps about them. Includes a dependency-free crypto lab that reproduces the app's PKCE, AES-GCM cookies and JWTs.
1. [HTTP, cookies and sessions](06-auth-security/01-http-cookies-sessions.md): cookie attributes, stateless sessions plus `session_version`, the cookie carrier
2. [OAuth 2.0, OpenID Connect and PKCE](06-auth-security/02-oauth-oidc-pkce.md): the Quran.com sign-in step by step, `state`, `nonce`, ID token verification, open redirects
3. [The encrypted session cookie and token refresh](06-auth-security/03-session-cookie-and-refresh.md): AES-GCM line by line, refresh token rotation, the H2 race and its fix
4. [Guests, player resolution and server-to-server trust](06-auth-security/04-guests-and-trust.md): signed guest tokens, never trusting a supplied player id, the Edge Function secret, timing attacks
5. [The request gate](06-auth-security/05-request-gate.md): CSRF and `proxy.ts`, the consent gate, input validation, injection and XSS, safe errors, secrets
6. [Privacy](06-auth-security/06-privacy.md): consent receipts, export, deletion and the erasure ledger, disconnect, retention jobs
- [Checkpoint](06-auth-security/checkpoint.md)

### [07 Feature deep dives](07-features/README.md) ✅
Each feature traced from the screen to the database, with the bugs and leftovers found on the way.
1. [The Quran reader](07-features/01-quran-reader.md): content API vs user API, the token cache, parallel pagination, audio, bookmarks sync
2. [Question generation](07-features/02-question-generation.md): the algorithm, fair shuffling, trivia, and the answer leak through option ids
3. [Multiplayer end to end](07-features/03-multiplayer.md): room lifecycle, scoring, deadlines and clock skew, heartbeats, polling, race-safe SQL
4. [Flashcards](07-features/04-flashcards.md): the lexicon, intake, the storage adapter and account migration, the queue, SM-2 and FSRS
5. [Memorization, progress and social](07-features/05-memorization-progress-social.md): the outbox, the progress read model, friends, invitations, dictionaries
- [Checkpoint](07-features/checkpoint.md)

### [08 Testing, scripts and deployment](08-testing-deployment/README.md) ✅
How the repo checks itself, how to add a check, and how a change reaches production.
1. [How the test suite works](08-testing-deployment/01-how-tests-work.md): the runner, module mocking, fakes, property and simulation tests, what the suite misses
2. [Writing a test](08-testing-deployment/02-writing-a-test.md): two failing tests that expose real bugs (a DST streak reset and the answer leak)
3. [Scripts and the data pipeline](08-testing-deployment/03-scripts.md): building and seeding the lexicon, the sample-mode footgun, local-stack test safety rules, operator scripts
4. [Lint, types, build and deployment](08-testing-deployment/04-build-deploy.md): what each check catches, env vars, Vercel, migrations and Edge Functions, deploy order, a CI workflow
- [Checkpoint](08-testing-deployment/checkpoint.md)

### [09 Capstone](09-capstone/README.md) ✅
Six real projects that change the repo across every layer, then a final exam. Each gives the problem with evidence, the files, the decisions, acceptance criteria and reviewer questions.
1. [Close the multiplayer answer leak](09-capstone/01-answer-leak.md): an end-to-end data contract change with a safe deploy order
2. [Dates, scripts and repo hygiene](09-capstone/02-dates-and-hygiene.md): the DST streak fix, a safe lexicon build, CI, dead code removal
3. [Harden the API](09-capstone/03-api-hardening.md): error leaks, a typed schema validator, rate limiting in Postgres
4. [Security headers and CSP](09-capstone/04-security-headers.md): an origin inventory, nonces vs `unsafe-inline`, report-only rollout
5. [Branded ids](09-capstone/05-branded-ids.md): making id mix-ups a compile error
6. [Build a feature: play again](09-capstone/06-feature-play-again.md): migration to button, with races and polling
- [Final exam](09-capstone/final-exam.md) ([answers](09-capstone/final-exam-answers.md))

### [Repo map](reference/repo-map.md)
Every source file with what it does and the lesson that covers it. Use it as a lookup and as a self-test.

## Where to get help

- Ask Claude Code beside the lesson (see "How to use this course").
- Official docs, which are worth bookmarking now:
  - JavaScript: [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide)
  - TypeScript: [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
  - React: [react.dev/learn](https://react.dev/learn)
  - Next.js: [nextjs.org/docs](https://nextjs.org/docs)
  - Supabase: [supabase.com/docs](https://supabase.com/docs)
  - PostgreSQL: [postgresql.org/docs](https://www.postgresql.org/docs/current/tutorial.html)
