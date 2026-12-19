# Module 08: Testing, scripts and deployment

Knowing how code works is half the job. The other half is knowing it **still** works after you change it, and getting it to users safely. This module covers the repo's test suite (how it's built, what it checks, what it misses), how to write a test, the operator scripts and data pipeline, and the path from a commit to production on Vercel and Supabase.

```mermaid
flowchart LR
    E["edit code"] --> L["npm run lint"]
    E --> T["npx tsc --noEmit"]
    E --> U["npm test<br/>(about 7 s)"]
    L & T & U --> PR["push branch, open PR"]
    PR --> V["Vercel preview build<br/>(the only automatic check)"]
    V --> M["merge to main"]
    M --> P["Vercel production deploy"]
    M -. "manual, operator" .-> S["Supabase: migrations,<br/>Edge Functions, secrets, cron"]
    P --> R["npm run verify:release<br/>smoke checks"]
```

## Lessons

1. [How the test suite works](01-how-tests-work.md)
2. [Writing a test](02-writing-a-test.md)
3. [Scripts and the data pipeline](03-scripts.md)
4. [Lint, types, build and deployment](04-build-deploy.md)
5. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

## Before you start

Install dependencies once (`npm ci`), then check that the three local gates pass on a clean checkout:

```bash
npm test             # about 7 seconds, prints "ok - ..." lines
npx tsc --noEmit     # no output means no type errors
npm run lint         # 0 errors (some warnings are expected)
```

`npm run build` needs Quran Foundation credentials in `.env.local` (lesson 8.4 explains why). If you don't have them yet, skip the build until you do.
