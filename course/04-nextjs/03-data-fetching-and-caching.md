# 4.3 Data fetching, caching, loading and errors

## Concept: async server components

A server component can be an `async` function and simply `await` its data before returning JSX. No `useEffect`, no loading state:

```tsx
// from src/app/quran/page.tsx
export default async function QuranHomePage() {
  const { chapters } = await getChapters();
  return (/* ...114 SurahCards... */);
}
```

Compare this with a client component, which must render first, fetch in an effect, store the result in state, and handle "loading" and "error" itself (Module 03). On the server, the data is ready *before* the HTML is sent.

The two ways the repo gets data:

```mermaid
flowchart LR
    subgraph A["Server component (e.g. /quran)"]
        A1["await getChapters()"] --> A2["Quran API<br/>(with secret credentials)"]
    end
    subgraph B["Client component (e.g. /play/[roomId])"]
        B1["useEffect → fetch('/api/multiplayer/state')"] --> B2["Route handler<br/>on the same Next.js server"] --> B3["Supabase"]
    end
```

Use the server-component way when the data is needed for the first paint and doesn't depend on per-user browser state. Use the client way for data that changes while the user watches (multiplayer), depends on browser storage, or comes after an interaction.

## Concept: caching `fetch`

Next.js extends `fetch` on the server with caching options. In Next.js 15 and later, **server `fetch` requests are not cached unless you opt in**. The repo opts in for Quran content, which almost never changes:

```ts
// from src/lib/api/verses.ts#L63
const response = await fetch(url, { next: { revalidate: 3600 } });
```

`next: { revalidate: 3600 }` means: store the response in Next.js's **Data Cache**, reuse it for every request (from any visitor) for up to 3,600 seconds, then fetch a fresh copy in the background. The first visitor to `/quran/surah/2` in an hour pays the API round-trip; everyone after gets it from cache.

The other options:

| Option | Behaviour |
|---|---|
| `next: { revalidate: N }` | cached, refreshed at most every N seconds |
| `cache: "force-cache"` | cached indefinitely |
| `cache: "no-store"` | never cached: always fetch |
| (none) | not cached (Next.js 15+ default) |

Where the repo sets them, and why:

- **Verses, chapters, word data: 3,600 s** ([`verses.ts`](../../src/lib/api/verses.ts), [`chapters.ts`](../../src/lib/api/chapters.ts), [`question-generator.ts#L89`](../../src/lib/game/question-generator.ts#L89)). The Quran text doesn't change.
- **Verse audio file lists: 86,400 s** (one day) ([`verse-audio.ts`](../../src/lib/api/verse-audio.ts)).
- **Search results: 300 s** ([`search.ts`](../../src/lib/api/search.ts)). Searches are varied; a short cache still helps repeated ones.
- **The central rule** is in [`src/lib/quran/client.ts#L96-L100`](../../src/lib/quran/client.ts#L96-L100), `createFetchInit`: every Quran Foundation request is cached for the requested time, defaulting to 3,600 s and **capped at 86,400 s**, unless the caller asks for `no-store`.
- **Anything per-user or live: `cache: "no-store"`.** Every client-side fetch of multiplayer state, the session and friend search uses it, and so does [`src/lib/multiplayer/server.ts`](../../src/lib/multiplayer/server.ts) when calling Edge Functions. Caching someone's game state or session would show stale or, worse, *another user's* data.

**Never cache responses that depend on who's asking.** This is a security rule as much as a performance one.

## Concept: static and dynamic rendering

Next.js decides per route whether it can render the page once at build time (**static**) or must render it per request (**dynamic**). A page becomes dynamic when it uses request-specific things: `searchParams`, `cookies()`, `headers()`, or uncached fetches.

You can force it. [`src/app/dev/auth/page.tsx#L6`](../../src/app/dev/auth/page.tsx#L6) and [`src/app/quran/settings/page.tsx#L6`](../../src/app/quran/settings/page.tsx#L6) both declare:

```ts
export const dynamic = "force-dynamic";
```

These are developer tools that show live configuration status and the current list of players. Rendering them once at build time would freeze stale data, and could bake environment checks into the build.

When you run `npm run build`, the output lists every route with a symbol showing whether it's static or dynamic. Exercise 4.3.1 has you read it.

## Concept: `notFound()` and `redirect()`

Server code can stop rendering and show the 404 page by calling `notFound()` from `next/navigation`:

```tsx
// from src/app/dev/auth/page.tsx#L8-L11
export default async function DevAuthPage() {
  if (!isDevAuthEnabled()) {
    notFound();
  }
  ...
```

This is also a small security measure: in production the developer sign-in page doesn't just say "disabled", it doesn't appear to exist.

`redirect(url)` works the same way for redirects in server components. The repo's redirects happen in route handlers instead, with `NextResponse.redirect` (lesson 4.4).

## Concept: `loading.tsx` and streaming

While an async server component is still awaiting data, Next.js can immediately send the nearest `loading.tsx` and then **stream** the real page in when it's ready. Under the hood it wraps the page in a React `<Suspense>` boundary with `loading.tsx` as the fallback.

[`src/app/loading.tsx`](../../src/app/loading.tsx) is a centred spinner. Because it's at the root, it covers every route. When you click a surah card, the spinner shows while `SurahPage` fetches, and the header stays interactive the whole time because the layout doesn't re-render.

## Concept: `error.tsx`

If rendering a route throws (an API outage, a bug), Next.js shows the nearest `error.tsx` instead of a blank page. [`src/app/error.tsx`](../../src/app/error.tsx):

```tsx
"use client";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (/* "Something went wrong" + Back to home + <Button onClick={reset}>Try again</Button> */);
}
```

- It **must** be a client component, because it has a button that calls `reset`, which re-renders the route to try again.
- In production, Next.js hides the real error message from the browser (for the same reason as `PublicError` in lesson 1.4: messages can leak internals). The browser only gets a `digest`, an id you can match to the full error in the server logs.

## Exercises

**4.3.1** Run `npm run build`. In the route table it prints at the end, find the legend for static (○) and dynamic (ƒ) routes. Which pages are static? Pick one static and one dynamic page and explain from the code why Next.js classified each that way.

**4.3.2** In [`src/lib/quran/client.ts#L83-L103`](../../src/lib/quran/client.ts#L83-L103), `createFetchInit`: what cache settings does a call get if it passes (a) nothing, (b) `revalidate: 600`, (c) `revalidate: 604800`, (d) `cache: "no-store"`?

**4.3.3** In your scratch folder, create a server page that fetches `https://api.quran.com/api/v4/chapters/1` and shows the name plus the current time. Try it with no cache option, with `next: { revalidate: 10 }`, and with `cache: "no-store"`, refreshing several times in production mode (`npm run build && npm start`). Describe how the time behaves in each case. (In dev mode, caching behaves differently, so use production mode for this one.)

**4.3.4** Add `src/app/scratch/slow/page.tsx` that awaits a 3-second delay (`await new Promise((r) => setTimeout(r, 3000))`) before rendering, and a `src/app/scratch/slow/loading.tsx` with a message. Navigate to it with a `<Link>`. Then make the page `throw new Error("boom")` and add a scratch `error.tsx`. Click "Try again".

**4.3.5** Explain in your own words why the multiplayer state route's data must never be fetched with `next: { revalidate }`, even for one second.

---

Next: [4.4 Route handlers: the backend](04-route-handlers.md)
