# Module 04: Next.js

React draws UI. It doesn't decide what URL shows which screen, how data gets from a server to the page, or where your backend lives. **Next.js** is the framework that answers those questions for Quran Arena. It gives the repo:

- **File-based routing**: folders under `src/app/` become URLs.
- **Server rendering**: pages can run on the server, fetch data with secret keys, and send finished HTML.
- **A backend in the same project**: `route.ts` files are HTTP endpoints, so there's no separate Express server.
- **A request gate**: `src/proxy.ts` runs before API requests.
- **A build and deploy story**: `next build`, then Vercel runs it.

The repo is on **Next.js 16** with the **App Router** (the `src/app/` folder). Much material online describes the older **Pages Router** (`pages/` folder, `getServerSideProps`); ignore that. Also note two recent changes that older tutorials won't mention: since Next.js 15, a page's `params` and `searchParams` are **Promises** you must `await`, and in Next.js 16 the file formerly called `middleware.ts` is called **`proxy.ts`**.

```mermaid
flowchart TB
    subgraph Browser
        CC["Client components<br/>'use client'<br/>state, effects, events"]
    end
    subgraph Server["Next.js server (Vercel)"]
        PX["proxy.ts<br/>(before /api/*)"]
        SC["Server components<br/>page.tsx, layout.tsx<br/>async, can fetch with secrets"]
        RH["Route handlers<br/>api/**/route.ts<br/>GET / POST / PATCH / DELETE"]
    end
    EXT["Quran API, Quran Foundation,<br/>Supabase"]

    Browser -- "GET /quran/surah/1 (page request)" --> SC
    SC -- "HTML + client component code" --> Browser
    CC -- "fetch('/api/...')" --> PX --> RH
    SC --> EXT
    RH --> EXT
```

## Lessons

1. [Routing and the App Router](01-routing.md)
2. [Server and client components](02-server-and-client-components.md)
3. [Data fetching, caching, loading and errors](03-data-fetching-and-caching.md)
4. [Route handlers: the backend](04-route-handlers.md)
5. [proxy.ts, configuration and the build](05-proxy-config-build.md)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

Keep the [Next.js docs](https://nextjs.org/docs) open; make sure the version selector says 16 and the router says "App Router".
