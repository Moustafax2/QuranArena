# 4.1 Routing and the App Router

## Concept: folders are URLs

In the App Router, **the folder path under `src/app/` is the URL**, and a folder only becomes a visitable page if it contains a `page.tsx`.

```
src/app/page.tsx                       →  /
src/app/quran/page.tsx                 →  /quran
src/app/quran/search/page.tsx          →  /quran/search
src/app/train/flashcards/review/page.tsx → /train/flashcards/review
```

Other files in those folders (like `ProgressPageClient.tsx` or `LoginPageClient.tsx`) are just modules that happen to live next to the page. They don't create routes. This is called **colocation**.

Here is every page in Quran Arena (run `find src/app -name page.tsx` to regenerate):

```mermaid
flowchart LR
    R["/"] --> Q["/quran"]
    Q --> QS["/quran/surah/[id]"]
    Q --> QP["/quran/page-view/[pageNumber]"]
    Q --> QSe["/quran/search"]
    Q --> QB["/quran/bookmarks"]
    Q --> QSt["/quran/settings"]
    R --> T["/train"]
    T --> TF["/train/flashcards"]
    TF --> TFx["/review /intake /select<br/>/browse /stats /settings"]
    T --> TM["/train/memorization-tester"]
    R --> P["/play"]
    P --> PR["/play/[roomId]"]
    R --> O["/progress /friends /account"]
    R --> L["/login /auth/callback /dev/auth"]
    R --> LG["/privacy /privacy/controls<br/>/terms /credits"]
```

### Exercise 4.1.1
Without opening the browser, predict what URL each of these files serves: `src/app/train/flashcards/stats/page.tsx`, `src/app/privacy/controls/page.tsx`, `src/app/progress/ProgressPageClient.tsx`. Then check.

## Concept: special files

Inside any route folder, Next.js looks for files with reserved names:

| File | Role |
|---|---|
| `page.tsx` | The UI for that URL. Must `export default` a component. |
| `layout.tsx` | UI that wraps this route **and every route below it**, and stays mounted while navigating between them. |
| `loading.tsx` | Shown instantly while the page's async work is in progress. |
| `error.tsx` | Shown if rendering the route throws. Must be a client component. |
| `not-found.tsx` | Shown for unknown URLs or when code calls `notFound()`. |
| `route.ts` | An HTTP endpoint instead of a page (lesson 4.4). |

Quran Arena has one of each at the root: [`layout.tsx`](../../src/app/layout.tsx), [`loading.tsx`](../../src/app/loading.tsx), [`error.tsx`](../../src/app/error.tsx), [`not-found.tsx`](../../src/app/not-found.tsx). Because they're at the root, they apply to every page.

They nest. Conceptually, for `/quran/surah/1` Next.js renders:

```tsx
<RootLayout>                 {/* src/app/layout.tsx */}
  <ErrorBoundary fallback={<Error />}>     {/* src/app/error.tsx */}
    <Suspense fallback={<Loading />}>      {/* src/app/loading.tsx */}
      <SurahPage params={...} />           {/* src/app/quran/surah/[id]/page.tsx */}
    </Suspense>
  </ErrorBoundary>
</RootLayout>
```

A `layout.tsx` inside `src/app/quran/` would wrap only the Quran pages. The repo doesn't have one, but that's how you'd add, say, a Quran-specific sidebar.

### The root layout

[`src/app/layout.tsx`](../../src/app/layout.tsx) is the only file that renders `<html>` and `<body>`. Read it now. It:

- loads three fonts with `next/font/google` (Geist, Geist Mono, and Amiri for Arabic) and exposes them as CSS variables, which is how `font-amiri` works (lesson 3.5),
- exports `metadata` and `viewport` objects: Next.js turns these into `<title>`, `<meta name="description">`, Open Graph tags and the theme colour in `<head>`,
- imports `globals.css` once for the whole app,
- renders `Providers`, `Header`, the page (`children`) inside `<main>`, `Footer`, and `SiteAnalytics`.

## Concept: dynamic segments

A folder name in square brackets is a **dynamic segment**: it matches any value, and the value is passed to the page as `params`.

```
src/app/quran/surah/[id]/page.tsx         matches /quran/surah/1, /quran/surah/114, /quran/surah/abc
src/app/play/[roomId]/page.tsx            matches /play/K7Q2XA
src/app/quran/page-view/[pageNumber]/page.tsx
```

[`src/app/quran/surah/[id]/page.tsx#L8-L16`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L8-L16):

```tsx
interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; translations?: string; ayah?: string }>;
}

export default async function SurahPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { mode = "ayah", translations, ayah } = await searchParams;
  const chapterNumber = parseInt(id, 10);
  ...
```

Points to notice:

- **`params` values are always strings.** The URL is text, so `id` is `"1"`, and the page converts it with `parseInt`. TypeScript types it as `string` for that reason.
- **`searchParams`** is the query string: for `/quran/surah/2?mode=mushaf&ayah=255`, it's `{ mode: "mushaf", ayah: "255" }`. Each one may be missing, hence the `?` types and the default `mode = "ayah"`.
- **Both are Promises** in current Next.js, so a server page `await`s them. A client page can't be `async`, so it unwraps them with React's `use()` instead: see [`src/app/play/[roomId]/page.tsx#L458-L460`](../../src/app/play/%5BroomId%5D/page.tsx#L458-L460), `const { roomId } = use(params);`.
- **Nothing validates them for you.** `/quran/surah/abc` gives `parseInt("abc")`, which is `NaN`. The surah page clamps the `ayah` parameter carefully (lines 27 to 33) but passes `chapterNumber` straight to the API. Exercise 4.1.3 asks you to find out what happens.

## Concept: navigating

**`<Link href="...">`** from `next/link` renders an `<a>` tag, but intercepts the click and swaps the page **without a full reload**: the layout, header and React state stay put, and only the page changes. It also prefetches linked pages in the background. Use it for every internal link. `SurahCard` and `NavLink` (Module 03) both use it.

**From code**, use the hooks from `next/navigation` (client components only):

| Hook | Gives you | Used in |
|---|---|---|
| `useRouter()` | `router.push(url)`, `router.replace(url)`, `router.back()`, `router.refresh()` | [`play/page.tsx`](../../src/app/play/page.tsx): `router.push(`/play/${data.code}...`)` after creating a room |
| `usePathname()` | the current path, e.g. `"/quran/surah/1"` | [`Header.tsx`](../../src/components/layout/Header.tsx) to highlight the active link; [`useAuth.ts`](../../src/lib/hooks/useAuth.ts) to re-read the session on navigation |
| `useSearchParams()` | the query string | [`SearchBar.tsx`](../../src/components/search/SearchBar.tsx) for the initial `?q=` |

**Full-page navigation** (`window.location.href = ...`) is used deliberately where a clean reload is wanted, as in `logout` in [`useAuth.ts#L172`](../../src/lib/hooks/useAuth.ts#L172): it goes to an API route that clears cookies and redirects, so a full reload guarantees no signed-in state survives in memory.

## Exercises

**4.1.2** Create `src/app/scratch/[word]/page.tsx` (your git-excluded scratch folder from Module 03) as a server component that displays `params.word` and every key in `searchParams`. Visit `/scratch/salam?a=1&b=2`. Then add `src/app/scratch/layout.tsx` that puts a coloured border around its `children`, and confirm it wraps both `/scratch` and `/scratch/salam`.

**4.1.3** Visit `/quran/surah/abc`, `/quran/surah/0`, `/quran/surah/115` and `/quran/page-view/abc` in dev mode. What do you see for each? Trace why in the code (which function receives `NaN`, and what does the API do with it?). Write down how you would make the page show the 404 page for invalid ids instead. (Hint: `notFound()` from `next/navigation`, used in [`src/app/dev/auth/page.tsx#L10`](../../src/app/dev/auth/page.tsx#L10).) Don't change the real page yet; this is a good candidate for your capstone or a small PR later.

**4.1.4** On `/quran`, click a surah card with the Network tab open. Is it a full page load (a document request) or something lighter? Now type the URL into the address bar and press Enter. What's different?

**4.1.5** In [`src/app/play/[roomId]/page.tsx`](../../src/app/play/%5BroomId%5D/page.tsx), find every use of `router.` and `searchParams`. What does the `?mode=` query parameter do on this page?

---

Next: [4.2 Server and client components](02-server-and-client-components.md)
