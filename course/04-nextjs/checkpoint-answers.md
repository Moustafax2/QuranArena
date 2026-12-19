# Module 04 checkpoint answers

**1.** `/quran/bookmarks`; none (it's a colocated module, not a `page.tsx`); `/api/social/invitations/{id}/accept` (a route handler, `POST`). (Lessons 4.1, 4.4)

**2.** `string`. URL segments are text, so `params` values are always strings; the page converts with `parseInt`. (4.1)

**3.** It's a server component (no `"use client"`), and hooks only work in client components. Fixes: move the interactive part into a separate client component and render it from the page (the usual answer, keeping the server-side data fetch), or mark the whole page `"use client"` and fetch data another way (worse here: it would lose server fetching with secret credentials). (4.2)

**4.** The build fails, because `client.ts` starts with `import "server-only"`. That's good: the file reads Quran Foundation credentials, and the error stops server code (and secrets) from ever being bundled into browser JavaScript. (4.2)

**5.** Only `NEXT_PUBLIC_SUPABASE_URL`. Renaming the service-role key with `NEXT_PUBLIC_` would copy it into the browser bundle, giving every visitor a key that bypasses all database security. (4.2)

**6.** It caches the response in Next.js's Data Cache and reuses it for all requests for up to an hour, then refreshes it. Used for Quran verses and chapters. Must never be used for per-user or live data, like multiplayer state or the session, because users would see stale or someone else's data. (4.3)

**7.** So the developer tools don't reveal that they exist in production: a 404 looks like any unknown URL. It reduces what an attacker learns about the app. (4.3)

**8.** (1) Identify the caller: 401 if not signed in, 503 if the session can't be checked. (2) Validate input: 400. (3) Do the work: 500 with a safe message (or a specific 4xx like 404/409 for rule violations). (4) Respond with JSON. (4.4)

**9.** Anything in the request is controlled by the caller, so any user could read another user's preferences by changing the parameter. The session is verified by the server, so it's the only trustworthy source of "who is this". (4.4)

**10.** Checking a session can refresh its tokens, which means setting new cookies, before the route knows its final response. The carrier collects those `Set-Cookie` headers, and the route copies them onto whatever response it returns, so refreshed tokens aren't lost. (4.4)

**11.** Cross-site request forgery (CSRF): another website making the user's browser send a state-changing request to Quran Arena with the user's cookies. The browser sets the `Origin` header itself, and page JavaScript can't override it, so a forged request reveals where it came from. (4.5)

**12.** `outputFileTracingIncludes` for `/api/hanswehr`. The SQLite file is opened by a runtime path string, not imported, so the build's file tracing can't discover it; without the setting it isn't packaged into the deployed function. (4.5)

Score: 10 or more, move on to Module 05. Below 9, reread the lessons named next to the ones you missed.
