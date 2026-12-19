# 4.4 Route handlers: the backend

Quran Arena has no separate backend server. Its backend is 39 **route handlers**: files named `route.ts` under [`src/app/api/`](../../src/app/api/). Each one answers HTTP requests at the URL its folder path describes.

## Concept: HTTP in five minutes

The browser and server talk in **requests** and **responses**.

A request has a **method**, a **URL** (path + query string), **headers** (metadata like `Cookie`, `Content-Type`), and sometimes a **body** (usually JSON).

| Method | Conventional meaning | Example in the repo |
|---|---|---|
| `GET` | read something; no side effects | `GET /api/multiplayer/state?game=...` |
| `POST` | create something or perform an action | `POST /api/multiplayer/submit-answer` |
| `PUT` | replace something | `PUT /api/flashcards/preferences` |
| `PATCH` | change part of something | `PATCH /api/flashcards/cards/{id}` |
| `DELETE` | delete something | `DELETE /api/flashcards/reviews/{id}` |

A response has a **status code**, headers, and a body.

| Code | Meaning | When the repo uses it |
|---|---|---|
| 200 | OK | success |
| 400 | Bad Request | the input was invalid (failed a type guard) |
| 401 | Unauthorized | not signed in, or the session expired |
| 403 | Forbidden | signed in or not, this isn't allowed (proxy's origin and consent checks) |
| 404 | Not Found | room or resource doesn't exist |
| 409 | Conflict | the request conflicts with current state (sign-in started on the wrong domain) |
| 500 | Internal Server Error | a bug or unexpected failure |
| 503 | Service Unavailable | a dependency (Quran Foundation, database) is down; try again |

Getting the status right matters: the client code branches on it (`if (response.status === 401) ...`), and a 4xx means "the client should change something" while a 5xx means "the server failed".

## Concept: a route handler

A `route.ts` exports one async function per HTTP method it supports:

```ts
// src/app/api/hello/route.ts  →  GET /api/hello?name=Moustafa
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name") ?? "guest";
  return NextResponse.json({ message: `Salam, ${name}` });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  return NextResponse.json({ received: body }, { status: 200 });
}
```

- A method that isn't exported gets an automatic **405 Method Not Allowed**.
- `request` is a standard web `Request`. `NextRequest` adds conveniences like `request.nextUrl` (a parsed `URL`) and `request.cookies`.
- `NextResponse.json(data, { status, headers })` builds a JSON response. Status defaults to 200.
- Route handlers always run on the server, so they can use secrets and server-only modules freely.

**Dynamic segments** work like pages: the second argument carries `params`, also a Promise:

```ts
// from src/app/api/flashcards/cards/[id]/route.ts#L8-L17
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  ...
  const { id } = await params;
```

## The API map

```
/api/auth/callback                          GET                OAuth redirect lands here (Module 06)
/api/auth/qf/login | logout | session       POST | POST,GET | GET
/api/auth/qf/bookmarks                      GET POST DELETE    Quran.com bookmark sync
/api/auth/qf/dev-login                      GET POST           fake sign-in for local development
/api/flashcards/cards[/{id}][/word/{wordId}] ...               the user's flashcard deck
/api/flashcards/reviews[/{id}]              GET POST DELETE    review history
/api/flashcards/preferences | reset         GET PUT | DELETE
/api/game/question                          GET                solo-mode questions
/api/memorization/question | attempts       GET | GET POST PUT DELETE
/api/multiplayer/create-room | join-room | leave-room | start-game | submit-answer | heartbeat-room   POST
/api/multiplayer/state                      GET                polled by useRoom / useGame
/api/multiplayer/guest-token                GET POST           guest identity
/api/privacy/consent | export | delete | disconnect             privacy rights (Module 06)
/api/progress                               GET                progress dashboard data
/api/quran/chapter-recitation/{reciter}/{chapter}   GET        audio URLs
/api/quran/verse-recitation/{reciter}/{chapter}     GET
/api/social/friends[/{userId}] | invitations[...] | users/search   friends and game invites
/api/hanswehr | muyassar                    GET                Arabic dictionary lookups
```

You'll go through these feature by feature in Modules 06 and 07.

## The anatomy of a typical route

Almost every route in the repo follows the same four steps. Learn this shape and you can read any of them.

```mermaid
flowchart TD
    A["1. Identify the caller<br/>session cookie / guest token"] -->|"none"| A1["401"]
    A -->|"check failed"| A2["503"]
    A --> B["2. Parse and validate input<br/>request.json(), searchParams, params"]
    B -->|"invalid"| B1["400"]
    B --> C["3. Do the work<br/>Supabase query, Edge Function, external API"]
    C -->|"error"| C1["500 with a safe message<br/>(details logged on the server)"]
    C --> D["4. Respond<br/>NextResponse.json(data)"]
```

[`src/app/api/flashcards/preferences/route.ts`](../../src/app/api/flashcards/preferences/route.ts) is a clean example (read the whole file):

```ts
export async function GET(request: Request) {
  const cookieCarrier = new NextResponse();
  const auth = await flashcardSession(request, cookieCarrier, getUsableSession);   // step 1
  if (auth.response) return auth.response;                                        // 401 or 503
  const { session } = auth;

  const supabase = createAdminSupabaseClient();                                   // step 3
  const { data, error } = await supabase
    .from("user_preferences").select("*").eq("user_id", session.player_id).single();

  if (error || !data) return NextResponse.json(null, { headers: cookieCarrier.headers });
  return NextResponse.json(data, { headers: cookieCarrier.headers });             // step 4
}
```

Notice **`.eq("user_id", session.player_id)`**. The user id comes from the *verified session*, never from the request body or URL. If it came from the request, any user could read anyone's preferences by sending a different id. This is the single most important security habit in backend code, and Module 06 returns to it.

[`src/lib/flashcard/auth-required.ts#L45-L59`](../../src/lib/flashcard/auth-required.ts#L45-L59), `flashcardSession`, is step 1 shared by every flashcard route. Its return type is a discriminated union (lesson 2.2): either `{ session }` or `{ response }`, so the route can't accidentally continue without a session. It also distinguishes "no session" (401) from "couldn't check the session" (503), so a Quran Foundation outage doesn't sign everyone out.

### The cookie carrier

You'll see `const cookieCarrier = new NextResponse();` at the top of many routes, and `headers: cookieCarrier.headers` on every response. Why?

Checking a session may need to **refresh** it: the access token from Quran Foundation expires, so the session code exchanges the refresh token for a new one and must store the new tokens in the cookie. But the route doesn't know yet what its final response will be. So it creates an empty `NextResponse` purely as a place to collect `Set-Cookie` headers (`getUsableSession(cookieCarrier.cookies)`), and then copies those headers onto whatever response it eventually returns. The comment at [`src/app/api/multiplayer/state/route.ts#L8-L9`](../../src/app/api/multiplayer/state/route.ts#L8-L9) explains what went wrong without it: a route polled every second would refresh the tokens and throw the rotated ones away.

### Redirects

Some routes answer with a redirect instead of JSON. The OAuth callback, [`src/app/api/auth/callback/route.ts`](../../src/app/api/auth/callback/route.ts), returns `NextResponse.redirect(url)` in every branch: back to `/login` with an error message, or on to the page the user came from. The browser follows it automatically.

## Server-side Node features

Route handlers run in Node.js, so they can use Node-only packages. [`src/app/api/hanswehr/route.ts`](../../src/app/api/hanswehr/route.ts) opens a SQLite file of the Hans Wehr Arabic dictionary with `better-sqlite3`:

```ts
let db: Database.Database | null = null;
function getDB() {
  if (!db) {
    const dbPath = path.join(process.cwd(), "data", "hanswehr.sqlite");
    db = new Database(dbPath, { readonly: true });
  }
  return db;
}
```

The `db` variable lives at module level, outside the handler, so it's opened once per server instance and reused across requests while that instance stays warm. On Vercel, each route runs as a *serverless function*; an instance can serve many requests before it's recycled. Module-level caches like this are a common, cheap optimisation, but never put per-user data in them: the next request on that instance might be a different user.

The `buildCandidates` function in the same file (lines 15 to 50) is worth reading for the Arabic: it normalises hamza forms and tries alternative spellings of weak and doubled roots so lookups succeed.

## Exercises

**4.4.1** Create `src/app/api/scratch/route.ts` (add `src/app/api/scratch/` to `.git/info/exclude` first) with `GET` returning `{ now: new Date().toISOString() }`, and `POST` that accepts `{ verseKey }`, validates it with your `isVerseKey` guard from exercise 2.2.2, and returns 400 or `{ ok: true }`. Test both with `curl`:

```bash
curl -i http://localhost:3000/api/scratch
curl -i -X POST http://localhost:3000/api/scratch -H "Content-Type: application/json" -d '{"verseKey":"2:255"}'
curl -i -X POST http://localhost:3000/api/scratch -H "Content-Type: application/json" -d 'not json'
curl -i -X DELETE http://localhost:3000/api/scratch
```

What status does each return? Did any of them hit `proxy.ts`'s origin check? (Lesson 4.5 explains.)

**4.4.2** Read [`src/app/api/flashcards/cards/[id]/route.ts`](../../src/app/api/flashcards/cards/%5Bid%5D/route.ts). Label each line with its step (1 to 4). Why does it build `dbUpdates` field by field instead of passing `updates` straight to `.update()`? Name the attack this prevents.

**4.4.3** Read [`src/app/api/multiplayer/state/route.ts`](../../src/app/api/multiplayer/state/route.ts) up to line 45. What does it validate about `code`, `room` and `game`, and how? What does a non-member get back when they look up a room by its share code, and why does the comment say "only the minimum information needed to join"?

**4.4.4** Read [`src/app/api/auth/qf/login/route.ts`](../../src/app/api/auth/qf/login/route.ts) line 46, the `redirectTo` check. What would go wrong if any `redirect_to` value were accepted? Try to think of an input that passes `startsWith("/")` but would still send the user to another website, and check whether the extra conditions block it.

**4.4.5** Pick any three routes from the API map you haven't read. For each, write one line: method, who may call it, what it validates, what it touches, what it returns.

---

Next: [4.5 proxy.ts, configuration and the build](05-proxy-config-build.md)
