# Module 00: Orientation

Before learning any syntax, get the app running and build a mental map of the repo. You don't need to understand the code yet. The goal is to know *where things live*, so that every later lesson has somewhere to hang.

## 1. Run the app

You need Node.js 20 or newer (`node -v` to check) and the `.env.local` file with the team's keys. Ask a teammate for those values; they are secrets and are never committed. The template is [`.env.example`](../../.env.example), which also documents what each variable does.

```bash
npm install          # downloads every package listed in package.json into node_modules/
cp .env.example .env.local   # then fill in the values
npm run dev          # starts the development server
```

Open http://localhost:3000. Click around: the Quran reader, Train, Play, Progress, the sign-in button.

> **What did `npm install` just do?** [`package.json`](../../package.json) lists the project's *dependencies* (libraries the app uses, like `next`, `react`, `@supabase/supabase-js`) and *devDependencies* (tools only used while developing, like `typescript` and `eslint`). `npm install` downloads them all into `node_modules/`. [`package-lock.json`](../../package-lock.json) records the exact versions so every teammate gets identical packages.

The `scripts` section of `package.json` defines shortcuts:

| Command | What it runs | Used for |
|---|---|---|
| `npm run dev` | `next dev` | Development server with live reload |
| `npm run build` | `next build` | Production build (also type-checks everything) |
| `npm run lint` | `eslint` | Style and bug checks |
| `npm test` | three test scripts | The test suite (Module 08) |

### Exercise 0.1
Run `npm test`. It should print many lines starting with `ok -`. Find the file that prints the first one (hint: look at the `test` script in `package.json`, then open the first file it runs).

## 2. A map of the repo

```
QuranArena/
├── src/                    ← all of the web app's code
│   ├── app/                ← pages and API routes. Folder names become URLs (Module 04)
│   │   ├── page.tsx        ← the home page, "/"
│   │   ├── layout.tsx      ← the HTML shell around every page
│   │   ├── quran/          ← the Quran reader, "/quran/..."
│   │   ├── train/          ← solo training modes, "/train/..."
│   │   ├── play/           ← multiplayer, "/play" and "/play/[roomId]"
│   │   ├── progress/ friends/ account/ privacy/ ...
│   │   └── api/            ← the backend: each route.ts answers HTTP requests
│   ├── components/         ← reusable React UI pieces (buttons, verse views, header...)
│   ├── contexts/           ← shared React state (the verse audio player)
│   ├── lib/                ← logic that isn't UI: game rules, scheduling, auth, database access
│   └── proxy.ts            ← runs before every /api request (security checks)
├── supabase/
│   ├── migrations/         ← the database schema, as numbered SQL files
│   ├── functions/          ← Edge Functions: multiplayer game logic running on Supabase
│   └── operations/         ← one-off SQL for privacy maintenance jobs
├── scripts/                ← tests and data-building scripts run from the command line
├── data/                   ← Arabic dictionary data (Hans Wehr, al-Muyassar)
├── public/                 ← static files served as-is (icons, manifest, service worker)
├── docs/                   ← design notes, audits and checklists written during development
└── course/                 ← this course
```

Roughly, the code splits like this:

```mermaid
flowchart TB
    subgraph Frontend["Frontend: runs in the browser"]
        C["src/components/"]
        H["src/lib/hooks/"]
        P["src/app/**/page.tsx<br/>(client parts)"]
    end
    subgraph Backend["Backend: runs on the server"]
        R["src/app/api/**/route.ts"]
        L["src/lib/ (most of it)"]
        X["src/proxy.ts"]
    end
    subgraph Database["Database layer: runs on Supabase"]
        M["supabase/migrations/*.sql"]
        F["supabase/functions/*"]
    end
    Frontend -->|"HTTP requests"| Backend
    Backend -->|"queries, function calls"| Database
```

The line between "frontend" and "backend" is blurrier in Next.js than in most frameworks, because a page file can run on the server *and* send code to the browser. Module 04 is about exactly that. For now, the rule of thumb is: **files that start with `"use client"` run in the browser; files that import `"server-only"` never do.**

### Exercise 0.2
Run these from the repo root and note the answers:

```bash
grep -rl '"use client"' src | wc -l      # how many files run in the browser?
grep -rl 'server-only' src | wc -l      # how many are server-only?
ls src/app/api                          # what groups of API routes exist?
ls supabase/migrations                  # how many migrations are there?
```

## 3. Following one request

The fastest way to understand a web app is to follow one user action all the way through. Here are two.

### Opening a surah: `/quran/surah/1`

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js server
    participant Q as Quran content API

    B->>N: GET /quran/surah/1
    Note over N: src/app/quran/surah/[id]/page.tsx runs ON THE SERVER<br/>with id = "1"
    N->>Q: getChapter(1) and getVersesByChapter(1) in parallel
    Q-->>N: chapter info + verses (JSON)
    Note over N: renders React components to HTML
    N-->>B: HTML page + JavaScript for the interactive parts
    Note over B: the page appears, then becomes interactive<br/>(audio buttons, mode switch)
```

Open [`src/app/quran/surah/[id]/page.tsx`](../../src/app/quran/surah/%5Bid%5D/page.tsx). Even without knowing React you can spot: it reads `id` from the URL (line 14), turns it into a number (line 16), and fetches the chapter and its verses at the same time with `Promise.all` (lines 19 to 22). The rest returns what looks like HTML. That's JSX, covered in Module 03.

### Answering a multiplayer question

```mermaid
sequenceDiagram
    participant B as Browser
    participant P as proxy.ts
    participant R as /api/multiplayer/submit-answer
    participant E as Supabase Edge Function<br/>submit-answer
    participant D as PostgreSQL

    B->>P: POST /api/multiplayer/submit-answer<br/>{ game_id, round_id, answer_verse_key }
    Note over P: same-origin check,<br/>consent check
    P->>R: request allowed through
    Note over R: who is this player?<br/>(session cookie or guest token)
    R->>E: POST with secret server header
    E->>D: check answer, award points atomically
    D-->>E: result
    E-->>R: JSON result
    R-->>B: JSON result
    Note over B: every second, useGame.ts polls<br/>/api/multiplayer/state to redraw scores
```

Open [`src/app/api/multiplayer/submit-answer/route.ts`](../../src/app/api/multiplayer/submit-answer/route.ts). It's about 45 lines. Read it top to bottom and try to match each part to an arrow in the diagram.

### Exercise 0.3
Open [`src/proxy.ts`](../../src/proxy.ts). Read only the comments (lines starting with `//`). In your own words, write down two things this file checks before letting a request reach an API route.

## 4. Where to look things up

| If you want to know... | Look in |
|---|---|
| What URL a page lives at | The folder path under `src/app/` |
| What the database stores | `supabase/migrations/`, and the TypeScript version in [`src/lib/supabase/types.ts`](../../src/lib/supabase/types.ts) |
| What shape some data has | `src/lib/types/` and the `types.ts` file in each `src/lib/<feature>/` folder |
| Why something was done a certain way | Comments mentioning "audit" or "review" point to `docs/`, e.g. [`docs/major-bug-triage.md`](../../docs/major-bug-triage.md) |
| Who changed a line and why | `git log -p -- <file>` or "Git: View Line History" in VS Code |

## 5. Set up your tools

- Install the VS Code extensions **ESLint**, **Tailwind CSS IntelliSense**, and **Markdown Preview Mermaid Support** (so the diagrams in this course render in VS Code's preview).
- Learn three shortcuts now, because you'll use them hundreds of times:
  - **Go to Definition**: `F12` (or Ctrl/Cmd-click a name). Jumps to where a function or type is defined.
  - **Find All References**: `Shift+F12`. Shows everywhere it's used.
  - **Quick Open**: `Ctrl+P` / `Cmd+P`. Type part of a filename to open it.
- Hover over any variable in a `.ts` file: VS Code shows its type. This is the most useful TypeScript feature for reading code, and Module 02 explains what you're seeing.

### Exercise 0.4
In [`src/app/quran/surah/[id]/page.tsx`](../../src/app/quran/surah/%5Bid%5D/page.tsx), Ctrl/Cmd-click `getVersesByChapter` on line 1. Which file did it open? It's a re-export. Keep following with F12 until you reach the function itself. Write down the chain of files. (You'll learn why the code is split like this in Module 01, lesson 4.)

---

Next: [Module 01: Modern JavaScript](../01-javascript/README.md)
