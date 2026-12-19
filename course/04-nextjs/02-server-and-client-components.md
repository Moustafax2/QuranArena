# 4.2 Server and client components

This is the most important concept in modern Next.js, and the one that confuses people most. Take it slowly.

## Concept: two places code can run

Every component in the App Router is one of two kinds:

| | **Server component** (the default) | **Client component** (`"use client"`) |
|---|---|---|
| Runs | on the server, while building the response | on the server once for the initial HTML, then **in the browser** |
| Can be `async` and `await` data | yes | no |
| Can read secrets (`process.env.QF_CLIENT_SECRET`), databases, files | yes | **never** (its code is shipped to every visitor) |
| Can use `useState`, `useEffect`, event handlers, `window`, `localStorage` | no | yes |
| Its JavaScript is sent to the browser | no | yes |

A file becomes a client component by starting with the directive:

```tsx
"use client";
```

Everything it imports also becomes part of the client bundle. So the directive marks a **boundary**: above it is server territory, below it is client territory.

```mermaid
flowchart TD
    subgraph S["Server only"]
        L["RootLayout"]
        SP["SurahPage (async)<br/>awaits getChapter, getVersesByChapter"]
    end
    subgraph C["Client ('use client' boundary)"]
        PR["Providers"]
        H["Header"]
        AV["AyahView"]
        VD["VerseDisplay"]
        BAR["VersePlayerBar"]
    end
    L --> PR --> H
    PR --> SP
    SP -- "props: verses (plain JSON data)" --> AV --> VD
    SP --> BAR
```

## Concept: how a page request works

When you open `/quran/surah/1`:

1. On the server, Next.js runs the server components (`RootLayout`, `SurahPage`). `SurahPage` awaits the Quran API.
2. It also renders the client components once on the server, to produce complete HTML.
3. It sends the browser: the HTML, plus a compact description of the server component output (the *RSC payload*), plus the JavaScript for the client components.
4. The browser shows the HTML immediately (fast first paint, good for search engines).
5. React loads the client JavaScript and **hydrates**: it attaches state and event handlers to the existing HTML. Now buttons work.

Server components never run in the browser at all. Their output arrives as already-rendered UI.

### Hydration mismatches

If a client component renders something different on the server than in the browser's first render (for example, it reads `localStorage`, `window.innerWidth`, `Math.random()` or the current time during render), React reports a **hydration mismatch**. The fix is to read browser-only values in a `useEffect`, which only runs in the browser, after hydration. That's why the repo's hooks start with neutral state (`loading: true`, `null`) and fill it in from an effect.

`suppressHydrationWarning` on `<html>` in [`layout.tsx`](../../src/app/layout.tsx) silences one specific case: browser extensions that modify the `<html>` tag before React hydrates.

## Concept: passing data across the boundary

A server component can render a client component and pass it props, but **props must be serialisable**: plain data that can be turned into JSON-like text (strings, numbers, booleans, `null`, arrays, plain objects, `Date`s and a few more). You can't pass a function from a server component to a client component, because there's no way to send a function over the network.

`children` is the exception that makes composition work: a client component can receive server-rendered content as `children`, like `Providers` (client) wrapping pages (server) in `layout.tsx`.

## The patterns in Quran Arena

Run these to see the split:

```bash
grep -rL '"use client"' src/app --include=page.tsx   # pages that are server components
grep -rl '"use client"' src/app --include=page.tsx   # pages that are client components
```

### Pattern 1: server page fetches, client components interact

[`src/app/quran/surah/[id]/page.tsx`](../../src/app/quran/surah/%5Bid%5D/page.tsx) is a server component. It fetches the chapter and verses on the server, using the Quran Foundation credentials, which never reach the browser. It passes plain `verses` data down to `AyahView` and `MushafView`, which are `"use client"` because they have play buttons, highlighting and bookmark toggles.

Why fetch on the server here? The verses are needed for the first paint, the credentials are secret, and the result can be cached and shared by every visitor (lesson 4.3).

[`src/app/quran/page.tsx`](../../src/app/quran/page.tsx) does the same with the surah list, and also reads a server-only environment variable (`ENABLE_QURAN_INTEGRATION_SETTINGS`) to decide whether to show a link.

### Pattern 2: thin server page, client component does the work

[`src/app/progress/page.tsx`](../../src/app/progress/page.tsx) is the whole file:

```tsx
import { ProgressPageClient } from "./ProgressPageClient";
export default function ProgressPage() {
  return <ProgressPageClient />;
}
```

and [`ProgressPageClient.tsx`](../../src/app/progress/ProgressPageClient.tsx) starts with `"use client"` and calls `useAuth()`. The progress dashboard depends on *who's looking* and combines server data with data stored in this browser's `localStorage` (guests' progress lives only there). That can only be done in the browser, so the page is just a shell. [`login/page.tsx`](../../src/app/login/page.tsx) is similar, but awaits `searchParams` on the server and passes `errorMessage` and `nextPath` as props.

### Pattern 3: the whole page is a client component

[`src/app/play/page.tsx`](../../src/app/play/page.tsx) and [`src/app/play/[roomId]/page.tsx`](../../src/app/play/%5BroomId%5D/page.tsx) start with `"use client"`. They're interactive from top to bottom and get all their data by calling the app's own API routes with `fetch` from the browser.

### Pattern 4: protecting server code with `server-only`

Server components can safely use secrets, but a *library file* like [`src/lib/quran/client.ts`](../../src/lib/quran/client.ts) could accidentally be imported by a client component one day, which would bundle the secret-reading code for the browser. To make that impossible, such files start with:

```ts
import "server-only";
```

If any client component imports this file, directly or through a chain of imports, **the build fails**. Run `grep -rl "server-only" src` to see which files are protected: the Quran API clients, the session and cookie code, the Supabase admin client, the multiplayer server calls.

## Concept: environment variables and the boundary

`process.env.X` reads configuration from `.env.local` locally, or from the hosting settings on Vercel.

- A normal variable (like `QF_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) is **only available on the server**. In a client component it's `undefined`.
- A variable whose name starts with **`NEXT_PUBLIC_`** is copied *into the browser JavaScript* at build time. Anyone can read it in the page source. Only put things there that are safe to publish.

In [`.env.example`](../../.env.example), `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are public; `QF_CLIENT_SECRET`, `QF_SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` and `MULTIPLAYER_SERVER_SECRET` are not, and must never get a `NEXT_PUBLIC_` prefix. The service-role key bypasses all database security (Module 05); leaking it would hand an attacker the whole database.

## Exercises

**4.2.1** Make `src/app/scratch/time/page.tsx` a server component that renders `new Date().toISOString()` and `process.env.QF_ENV`. Add a client component next to it that renders the same two values. Compare what each shows. Check the browser's page source (View Source) for both.

**4.2.2** In your client component, render `Math.random()` directly. What warning appears in the browser console? Fix it by moving the value into state set in a `useEffect`.

**4.2.3** ⚠ Break it on purpose: in a client component (your scratch one), add `import { getChapters } from "@/lib/api";` and run `npm run build` (or just watch the dev server). What error do you get, and which line of which file causes it? Revert.

**4.2.4** Try to pass a function as a prop from a server page to a client component (e.g. `onSelect={() => {}}`). Read the error. Explain in one sentence why it can't work.

**4.2.5** For each page in this list, say whether it's a server or client component, and give the main reason it was built that way: `/quran`, `/quran/surah/[id]`, `/train`, `/progress`, `/play`, `/login`, `/dev/auth`.

**4.2.6** Find every `NEXT_PUBLIC_` variable read anywhere in `src/` (`grep -rn "NEXT_PUBLIC_" src`). For each, confirm it's safe to be public.

---

Next: [4.3 Data fetching, caching, loading and errors](03-data-fetching-and-caching.md)
