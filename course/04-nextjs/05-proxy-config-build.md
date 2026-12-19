# 4.5 proxy.ts, configuration and the build

## Concept: `proxy.ts`

A file named `proxy.ts` in `src/` (called `middleware.ts` before Next.js 16) runs **before** matching requests reach a page or route handler. It can let the request through, change it, redirect it, or answer it directly. It's the right place for checks that apply to many routes at once.

Quran Arena's [`src/proxy.ts`](../../src/proxy.ts) is 41 lines. Its last line decides which requests it sees:

```ts
export const config = { matcher: ["/api/:path*"] };
```

So it runs for **every API request** and nothing else (pages aren't affected).

```mermaid
flowchart TD
    R["Request to /api/..."] --> M{"Method is GET,<br/>HEAD or OPTIONS?"}
    M -->|"no (POST, PUT, PATCH, DELETE)"| O{"Origin header ==<br/>this site's origin?"}
    O -->|no| F1["403 Invalid request origin"]
    O -->|yes| X
    M -->|yes| X{"Exempt path?<br/>/api/privacy/*, logout, callback"}
    X -->|yes| OK["NextResponse.next():<br/>continue to the route handler"]
    X -->|no| U{"Consent cookie says<br/>under 13?"}
    U -->|"yes, and not /api/quran/*"| F2["403 UNDERAGE"]
    U -->|no| S{"Signed in, or starting sign-in,<br/>without a valid consent receipt?"}
    S -->|yes| F3["403 CONSENT_REQUIRED"]
    S -->|no| OK
    U -. "token check throws" .-> F4["503 Privacy controls unavailable"]
```

Read the file alongside the diagram. The three checks:

1. **Same-origin check for state-changing requests** (lines 7 to 11). A request that changes something (`POST`, `PUT`, `PATCH`, `DELETE`) must carry an `Origin` header equal to this site's own origin. This blocks **cross-site request forgery (CSRF)**: an attacker's website can make your browser send a POST to quranarena.ca *with your cookies attached*, but it can't fake the `Origin` header. `sameOrigin` is in [`src/lib/privacy/tokens.ts#L37-L40`](../../src/lib/privacy/tokens.ts#L37-L40). Module 06 covers CSRF properly.
2. **Under-13 block** (lines 23 to 27). If the signed consent cookie says the visitor declared they're under 13, API requests are refused, except reading Quran content.
3. **Consent required for accounts** (lines 28 to 31). A signed-in request, or one starting sign-in, needs a valid consent receipt.

Some paths are **exempt** (line 14): privacy-rights routes must keep working after consent is withdrawn (you must always be able to export or delete your data), and logout and the OAuth callback must work to sign in and out. The comment is careful to say this isn't an auth bypass: each exempt handler still checks identity itself.

Every response gets `Cache-Control: private, no-store, max-age=0`, so no browser or shared cache ever stores an API response (lesson 4.3's rule, enforced in one place).

If anything throws while checking tokens, the proxy answers **503** rather than letting the request through. That's called **failing closed**: when a security check can't run, deny.

### Why not put these checks in each route?

Because then one forgotten route would be a hole. A single gate in front of all `/api/*` routes means new routes are protected by default. Defence in depth still applies: routes do their own identity checks too.

**Exercise 4.4.1, revisited:** your `curl -X POST` got a 403 "Invalid request origin" because `curl` sends no `Origin` header. Add `-H "Origin: http://localhost:3000"` and try again.

## Concept: `next.config.ts`

[`next.config.ts`](../../next.config.ts) holds framework settings. Quran Arena's has just one:

```ts
const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/muyassar": ["./data/al-muyassar-fi-al-gharib.json"],
    "/api/hanswehr": ["./data/hanswehr.sqlite"],
  },
};
```

When Next.js builds for deployment, it traces which files each route needs and packages only those. It can see `import` statements, but not a file opened at runtime by a path string, like `path.join(process.cwd(), "data", "hanswehr.sqlite")` in the Hans Wehr route. Without this setting, the dictionary files would be missing on Vercel and those routes would fail in production while working perfectly on your machine. This is a good example of a config line that exists because of a real deployment bug.

## Concept: environment files

| File | Committed? | Purpose |
|---|---|---|
| `.env.example` | yes | documents every variable, with no real values |
| `.env.local` | **no** (git-ignored by `.env*` in `.gitignore`) | your real local values |
| Vercel project settings | n/a | production and preview values |

Read the comments in [`.env.example`](../../.env.example) now. You'll recognise most variables from this module and the next two. `QF_ENV` switches between Quran Foundation's `prelive` (test) and `production` environments, and `NEXT_PUBLIC_SUPABASE_TARGET=local` points the app at a local Supabase instead of the hosted one (Module 05).

## Concept: building and running

```bash
npm run dev     # development: fast refresh, detailed errors, no type-check gate, Strict Mode double effects
npm run build   # production build: type-check, compile, optimise, decide static vs dynamic (it does not run ESLint; use npm run lint)
npm start       # run the production build locally
```

Always test anything performance- or cache-related with `build` + `start`; dev mode behaves differently on purpose.

## Concept: deployment on Vercel

Quran Arena is deployed on **Vercel**, the company behind Next.js. When code is pushed to GitHub:

- Every **pull request** gets a **preview deployment** at its own URL. You've already seen this: the `vercel[bot]` comment on the course's own PR links a preview build of that branch.
- Merging to `main` deploys to **production** (quranarena.ca).
- Server components and route handlers run as **serverless functions**: short-lived Node instances started on demand, which is why module-level state (like the SQLite handle in lesson 4.4) only lives as long as an instance stays warm.
- Static assets and cached pages are served from Vercel's CDN.

Supabase (database and Edge Functions) is deployed separately with the Supabase CLI. Module 08 covers the full release process, including `npm run verify:release`.

## Other things Next.js and the repo set up

- **`public/`** files are served as-is from the site root: `/logo.svg`, `/manifest.json` (lets phones "install" the site as an app, with name, colours and icons), `/icons/...`.
- **`public/sw.js`** is a service worker that does the opposite of what you'd expect: it deletes an old offline cache and **unregisters itself**. The comment says why: the earlier blanket offline caching was retired until a proper design exists. [`ServiceWorkerRegister.tsx`](../../src/components/ServiceWorkerRegister.tsx) registers it so existing visitors' browsers pick up the clean-up. Shipping a "kill switch" service worker is the standard way to remove a bad one, since you can't delete a service worker from a user's browser directly.
- **`next/font/google`** in `layout.tsx` downloads the fonts at build time and serves them from the site itself, so visitors' browsers never contact Google.
- **Analytics** ([`SiteAnalytics.tsx`](../../src/components/SiteAnalytics.tsx)) uses Vercel Analytics but strips query strings (OAuth callbacks carry `?code=&state=`) and replaces room ids with `[roomId]` before anything is sent. A small, deliberate privacy decision worth noticing.

## Exercises

**4.5.1** Using `curl` against your dev server, produce each of these responses from `proxy.ts`: a 403 "Invalid request origin", a request that passes the origin check, and (if you have dev auth enabled) a 403 `CONSENT_REQUIRED`. For each, explain which line of `proxy.ts` decided it.

**4.5.2** Answer from the code: can an under-13 visitor still read Quran verses through the API? Can they export their data? Point to the lines.

**4.5.3** Why does `proxy.ts` skip the origin check for `GET`? What rule must every `GET` route therefore follow? (Think about what an attacker's page could trigger with an `<img src="https://quranarena.ca/api/...">` tag.)

**4.5.4** ⚠ Comment out the `outputFileTracingIncludes` entry for `/api/hanswehr` and run `npm run build`. Then look inside `.next/server/app/api/hanswehr/` for a trace file (`*.nft.json`) and check whether the SQLite file is listed. Restore the config. (If you can't find it, explain in words what would happen on Vercel.)

**4.5.5** Open the Vercel preview link from the bot comment on this course's PR. Note which environment it's connected to (does sign-in work? does the Quran load?). Why might preview deployments use different environment variables from production?

---

Next: [Checkpoint](checkpoint.md)
