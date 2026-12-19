# Module 09: Capstone

Modules 00 to 08 taught you to read this repo. The capstone is where you change it. Every project below fixes a real problem found while writing the course, or adds a real feature, and each one crosses more than one layer: SQL, Edge Functions, API routes, React, tests, deployment.

These aren't toy exercises with an answer key. Each project gives you the problem, evidence that it's real, the files involved, the decisions you'll have to make, acceptance criteria, and the questions a reviewer would ask. The design and the code are yours.

## The projects

| # | Project | Layers | Size | Proves you can |
|---|---|---|---|---|
| 1 | [Close the multiplayer answer leak](01-answer-leak.md) | generator, SQL, Edge Function, state route, React, test | L | change a data contract end to end without breaking live games |
| 2 | [Dates, scripts and repo hygiene](02-dates-and-hygiene.md) | pure TS, scripts, CI, dead code | M | fix time-zone bugs, write CI, remove code safely |
| 3 | [Harden the API](03-api-hardening.md) | route handlers, a shared helper, SQL | L | stop error leaks, validate input with types, add rate limiting |
| 4 | [Security headers and CSP](04-security-headers.md) | `next.config.ts` or `proxy.ts`, browser | M | lock down what the browser may load, without breaking audio, fonts or analytics |
| 5 | [Branded ids](05-branded-ids.md) | TypeScript types across `lib/` and routes | M | use the type system to make a class of bugs impossible |
| 6 | [Build a feature: play again](06-feature-play-again.md) | migration, SQL function, route, React, test | XL | design and ship a feature from the database to the button |

Then:

- [Final exam](final-exam.md) ([answers](final-exam-answers.md)): questions that cut across the whole repo.
- [Repo map](../reference/repo-map.md): every source file in one place, with what it does and where the course covers it.

**Suggested order:** 2, 5, 1, 3, 4, 6. Project 2 is warm-up and adds the CI that checks everything after it. Project 5 makes the types stricter before you touch multiplayer. Project 6 is last because it uses everything.

## How to work on a project

```mermaid
flowchart TD
    R["Read the project page<br/>and every file it links"] --> D["Write a short design note<br/>(what changes, in what order, what could break)"]
    D --> B["git switch -c capstone/&lt;name&gt; main"]
    B --> T["Write the failing test first"]
    T --> C["Change the code in small commits"]
    C --> G["Run the gates:<br/>lint · tsc · npm test · build"]
    G -- "red" --> C
    G -- "green" --> P["Open a PR with the template below"]
    P --> Rv["Review: answer the project's<br/>reviewer questions in the PR"]
    Rv --> M["Merge, then do the deploy steps<br/>in the order the project gives"]
```

1. **One branch per project**, from `main`: `git switch -c capstone/answer-leak main`. Not on the course branch.
2. **Design note first.** Half a page in the PR description: what changes, in what order, what could break, how you'll know. If you can't write it, you haven't read enough yet.
3. **Failing test first** (lesson 8.2). It shows the bug is real and that your test can see it.
4. **Small commits.** One idea each, with a message that says why.
5. **All four gates green** (lesson 8.4): `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build` with QF credentials in `.env.local`.
6. **Deploy in order** if the project touches Supabase (lesson 8.4, "Order matters").

You can ask Claude Code for help, but use it like a senior teammate: ask it to review your design, explain an error, or check your reasoning. If it writes the code, you've skipped the part that makes you better.

### PR template

```markdown
## Problem
What's wrong, with evidence (a failing test, a log, a line link).

## Design
What changes, in which layers, and why this approach over the alternative.

## Deploy order
Migrations, Edge Functions, Vercel. "None" if app-only.

## Testing
The new test(s), what they assert, and proof they failed before the fix.

## Reviewer questions
Answers to the questions at the end of the project page.
```

## Definition of done

A project is done when:

- [ ] The problem is shown by a test that failed before and passes after.
- [ ] All four gates pass.
- [ ] No unrelated changes in the diff.
- [ ] Every reviewer question on the project page is answered in the PR.
- [ ] If Supabase changes: the migration is new (never an edit to an old one), numbered above every existing file, and the deploy order is written down.
- [ ] You can explain every line of the diff without looking at notes.

The last item is the real one.

## What "expert" means here

The course set a bar: advanced in the languages, and knowing this repo front to back. Here's that bar as things you can do, with where each was taught and which capstone project proves it.

| You can... | Taught in | Proved by |
|---|---|---|
| Predict the output of async JS involving promises, microtasks and closures | 01, 1.5 | 1, 6 |
| Write generic, narrowing, discriminated-union TypeScript that needs no `any` and few casts | 02, 2.5 | 3, 5 |
| Explain every re-render in a component and fix effect bugs | 03 | 1, 6 |
| Say for any file whether it runs on the server, the client, or both, and why | 04 | 3, 4 |
| Write a migration and a race-safe PL/pgSQL function, and explain its locks | 05 | 1, 3, 6 |
| Trace a sign-in from button to cookie, and explain each security check on the way | 06 | 3, 4 |
| Trace any feature from the screen to the table and back | 07 | 1, 6 |
| Write a test that isolates a module from network, clock and time zone | 08 | all |
| Deploy a change across Vercel and Supabase without a broken window | 08 | 1, 3, 6 |

When you can do every row without notes, and the final exam feels routine, you've met the bar.
