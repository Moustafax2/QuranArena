# 6.1 HTTP, cookies and sessions

Before OAuth or encryption, you need the mechanics underneath: how a server that forgets everything between requests can still know who you are.

## Concept: HTTP is stateless

Each HTTP request is independent. When your browser sends `GET /api/flashcards/cards`, the server receives a method, a path, some headers and maybe a body. Nothing in the protocol says "this is the same person who signed in two minutes ago." If the server is to know, the browser must send proof **with every request**.

On Vercel this is even more literal: your route handler may run on a different machine for each request, and a machine may be thrown away at any time. Anything kept in a JavaScript variable is per-instance and temporary. (Remember this; lesson 6.3 shows code that is deliberately limited by it.)

## Concept: cookies

A **cookie** is a name/value pair the server asks the browser to store and send back automatically.

```
# Response from the server
HTTP/1.1 200 OK
Set-Cookie: qf_session=rYdEgr5A...; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Lax

# Every later request from that browser to the same site
GET /api/auth/qf/session HTTP/1.1
Cookie: qf_session=rYdEgr5A...; quranarena_privacy=eyJhbGciOi...
```

The attributes after the value are security controls. Each one blocks a specific attack:

| Attribute | What it does | Attack it blocks |
|---|---|---|
| `HttpOnly` | JavaScript in the page can't read the cookie (`document.cookie` doesn't show it) | an XSS bug (attacker script running in your page) stealing the session |
| `Secure` | sent only over HTTPS | someone on the same Wi-Fi reading it off plain HTTP |
| `SameSite=Lax` | not sent on cross-site sub-requests (images, `fetch`, form POSTs from another site); sent on top-level navigations like clicking a link | most cross-site request forgery (CSRF, lesson 6.5) |
| `Path=/` | sent for every path on the site | (scope, not security) |
| `Max-Age` | seconds until the browser deletes it; `0` deletes now | sessions living forever on shared computers |

Find them in the code: [`src/lib/qf-user/session.ts` L76-L84](../../src/lib/qf-user/session.ts#L76-L84):

```ts
function getCookieSecurityOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
```

`secure` is only on in production because `http://localhost:3000` isn't HTTPS, and a `Secure` cookie would never be stored in development. The privacy cookies use the same options from [`src/lib/privacy/tokens.ts` L6-L9](../../src/lib/privacy/tokens.ts#L6-L9).

**Deleting a cookie** means setting it again with `maxAge: 0`. See `clearQfCookies` at [session.ts L102-L106](../../src/lib/qf-user/session.ts#L102-L106). There is no "delete" header; the server overwrites with an empty value that expires immediately.

**Size limit.** Browsers drop cookies larger than about 4 KB, silently. [session.ts L93-L98](../../src/lib/qf-user/session.ts#L93-L98) throws if an encrypted cookie would pass 3,800 bytes, so a too-big session fails loudly on the server instead of mysteriously not sticking in the browser. That limit is also why the ID token (a long JWT) is stored in its own cookie, `qf_id_token`, separate from `qf_session` ([L126-L134](../../src/lib/qf-user/session.ts#L126-L134)).

## The app's cookies

| Cookie | Set by | Contents | Lifetime | Protection |
|---|---|---|---|---|
| `qf_session` | callback, session refresh | the session: tokens, player id, session_version, user profile | 14 days | **encrypted** (AES-GCM) |
| `qf_id_token` | same | the OIDC ID token | 14 days | encrypted |
| `qf_login_txn` | `POST /api/auth/qf/login` | state, nonce, PKCE verifier, redirect path | 15 minutes | encrypted |
| `quranarena_guest_session` | `POST /api/multiplayer/guest-token` | `{ playerId }` | 7 days (but the guest expires after 24 h idle) | **signed** JWT |
| `quranarena_privacy` | `POST /api/privacy/consent` | consent receipt id, version, eligibility | 1 year | signed JWT |

Signed and encrypted are different, and lesson 6.3 explains why each cookie gets the one it gets.

## Concept: two ways to keep a session

A session links "this browser" to "player X". There are two classic designs.

**Server-side sessions.** The cookie holds only a random id (`sid=8f3a...`). The server stores `8f3a... → player X, tokens, expiry` in a database or Redis. To sign someone out you delete the row.

**Client-side (stateless) sessions.** The cookie holds the session data itself, protected so the browser can't read or change it. The server stores nothing per session. Fast, and no session table, but there's a catch: **how do you revoke a cookie you no longer control?** If it's valid until it expires, a stolen cookie works for 14 days.

Quran Arena uses **client-side sessions plus one database number**. Every `players` row has a `session_version` integer, and every session cookie records the version that was current when it was created. On every request, [`getUsableAccount` L342-L348](../../src/lib/qf-user/session.ts#L342-L348) reads the player row and compares:

```ts
const { data: player, error } = await createAdminSupabaseClient().from("players")
  .select("*").eq("id", session.player_id).maybeSingle();
if (error) throw new Error("Could not verify account session.");
if (!player || player.session_version !== session.session_version) {
  clearQfCookies(cookieStore);
  return null;
}
```

To end every session for an account, the server runs `invalidate_player_sessions`, which is one SQL line ([migration 009 L26-L29](../../supabase/migrations/009_privacy_controls.sql#L26-L29)):

```sql
update public.players set session_version = session_version + 1 where id = target_player;
```

Every cookie anywhere in the world for that player now carries an old number and is rejected on its next use. You get revocation without a session table. The cost is one database read per request, which the app is already doing to load the player.

```mermaid
sequenceDiagram
    participant B as Browser (cookie says v=3)
    participant S as Server
    participant D as players table
    B->>S: GET /api/auth/qf/session
    S->>D: select * where id = player_id
    D-->>S: session_version = 3
    S-->>B: 200, signed in
    Note over D: user clicks "Disconnect" on another device<br/>session_version becomes 4
    B->>S: GET /api/auth/qf/session
    S->>D: select * where id = player_id
    D-->>S: session_version = 4
    S-->>B: 200 isAuthenticated:false, Set-Cookie qf_session=; Max-Age=0
```

## Concept: reading and writing cookies in Next.js

Two APIs appear in the code:

- **Reading** in a route handler or server component: `const store = await cookies()` from `next/headers`, then `store.get("qf_session")?.value`. See `readSessionCookie` at [session.ts L136-L153](../../src/lib/qf-user/session.ts#L136-L153).
- **Writing** on a response: `response.cookies.set(name, value, options)`. This adds a `Set-Cookie` header to that particular response.

The second point causes a pattern you've seen in Module 04, the **cookie carrier**. Session code may need to write cookies (a token refresh rotates them) before the route knows what response it will send. So routes create an empty response first and hand its cookie store down, then copy its headers onto whatever they finally return. [`src/app/api/auth/qf/session/route.ts`](../../src/app/api/auth/qf/session/route.ts):

```ts
const cookieCarrier = new NextResponse();             // L6
const account = await getUsableAccount(cookieCarrier.cookies);   // L11
...
return NextResponse.json({ ... }, { headers: cookieCarrier.headers });  // L19-L29, L34-L44
```

Note that the **error** response at L45-L59 also passes `cookieCarrier.headers`. The comment at [session.ts L315-L320](../../src/lib/qf-user/session.ts#L315-L320) explains why: if a refresh already rotated the tokens and the error response drops the new cookies, the browser keeps a refresh token that has been spent, and the user is signed out on the next request. Forgetting the carrier on one error path is a real bug class here.

## Concept: where the session is checked

There is no single "auth middleware" that blocks unauthenticated requests. `src/proxy.ts` (lesson 6.5) checks origin and consent but not identity. **Each route decides** what identity it needs:

- Flashcard routes need an account: [`flashcardSession`](../../src/lib/flashcard/auth-required.ts#L45) returns a 401 or 503 response if there isn't one.
- Multiplayer routes accept an account **or** a guest: `resolvePlayerSession` (lesson 6.4).
- Quran text routes (`/api/quran/*`) need nobody.

This is a common and reasonable design, with one rule you must follow when adding a route: **resolve the identity on the server from cookies, never from the request body or query string.** You'll see that rule written as a comment in [resolve-player.ts L18](../../src/lib/multiplayer/resolve-player.ts#L18).

## Exercises

**6.1.1** Run the app (`npm run dev`), open DevTools → Application → Cookies, sign in as a guest by joining a multiplayer lobby, and list every cookie for `localhost`. Which ones are `HttpOnly`? Try `document.cookie` in the console. Which names appear and why?

**6.1.2** With curl, look at a real `Set-Cookie` header:

```bash
curl -i -X POST http://localhost:3000/api/multiplayer/guest-token -H "Origin: http://localhost:3000"
```

Identify each attribute. Now repeat without the `Origin` header. What status do you get, and which file produced it?

**6.1.3** Write down what an attacker who steals a `qf_session` cookie can do, for how long, and the two ways the account owner (or the app) can stop them. Point to the line of code behind each.

**6.1.4** `getUsableAccount` reads the `players` row with `select("*")` on every request. Suppose a request arrives with a cookie whose `player_id` refers to a deleted player. Trace what happens, line by line, and what the browser ends up with.

**6.1.5** The flashcard helper [`carriesSessionCookie`](../../src/lib/flashcard/auth-required.ts#L14-L20) parses the `Cookie` header by hand instead of using `cookies()`. Read the comment at the top of that file and explain why. (Hint: who imports it?)

---

Next: [6.2 OAuth 2.0, OpenID Connect and PKCE](02-oauth-oidc-pkce.md)
