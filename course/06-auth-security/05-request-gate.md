# 6.5 The request gate: CSRF, consent, validation, errors and secrets

Lessons 6.2 to 6.4 were about identity. This lesson covers the other defenses every request passes through, starting with `src/proxy.ts`, which runs before every API route, and then the habits that keep individual routes safe: validating input, keeping error details on the server, rendering untrusted HTML carefully, and handling secrets.

## Concept: cross-site request forgery (CSRF)

Cookies are sent automatically. That's convenient, and it's the root of CSRF. Suppose you're signed in to Quran Arena and you visit `evil.example`, which contains:

```html
<form action="https://www.quranarena.ca/api/privacy/delete" method="POST">
  <input name="confirmation" value="DELETE">
</form>
<script>document.forms[0].submit()</script>
```

Your browser sends that POST **with your cookies**, so the server sees a valid session. Without protection, visiting a page could delete your account. The attacker never sees your cookie; they just make your browser use it.

Defenses, from oldest to newest:

| Defense | How it works | In this repo |
|---|---|---|
| CSRF tokens | a secret per form that a cross-site page can't read | not used |
| `SameSite=Lax` cookies | the browser doesn't attach the cookie to cross-site POSTs or `fetch` | yes, all cookies (lesson 6.1) |
| **Origin check** | browsers add an `Origin` header to every POST; the server rejects foreign ones | yes, `src/proxy.ts` |
| JSON-only bodies | an HTML form can't send `Content-Type: application/json` without triggering CORS | partly, most routes parse JSON |

Using two independent layers is **defense in depth**. `SameSite` depends on the browser (old ones ignore it, and "same-site" treats sibling subdomains as the same site); the Origin check is enforced by our own server.

## The proxy, line by line

[`src/proxy.ts`](../../src/proxy.ts) is the Next.js 16 replacement for `middleware.ts` (Module 04, lesson 4.5). `config.matcher` at L41 makes it run for every path under `/api/`.

```mermaid
flowchart TD
    A["request to /api/**"] --> B{"method is GET,<br/>HEAD or OPTIONS?"}
    B -->|no| C{"sameOrigin()?"}
    C -->|no| X1["403 Invalid request origin"]
    C -->|yes| D
    B -->|yes| D{"exempt path?<br/>/api/privacy/*, logout, callback"}
    D -->|yes| OK["continue to route<br/>Cache-Control: private, no-store"]
    D -->|no| E{"consent cookie says<br/>eligible: false?"}
    E -->|"yes, and not /api/quran/*"| X2["403 UNDERAGE"]
    E -->|no| F{"signed in, or starting sign-in?"}
    F -->|no| OK
    F -->|yes| G{"valid consent receipt<br/>in the database?"}
    G -->|no| X3["403 CONSENT_REQUIRED"]
    G -->|yes| OK
    E -. "any check throws" .-> X4["503, fail closed"]
```

**L7-L11: the CSRF check.** Any method that can change state must carry an `Origin` header equal to the request's own origin. [`sameOrigin`](../../src/lib/privacy/tokens.ts#L37-L40):

```ts
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}
```

A **missing** `Origin` is rejected too (`origin !== null`). Browsers always send it on POST, so only non-browser clients (curl, scripts) lack it. Rejecting them is the safe default: an attacker can't get a victim's browser to *omit* the header.

GET is exempt, which is only safe because **GET routes must not change state**. That's a rule you must keep when adding routes. Exercise 6.5.2 finds the one place the repo bends it.

**L14: exemptions.** Privacy routes stay reachable after consent is withdrawn (you must be able to delete your data without first agreeing to anything); logout and the OAuth callback too. The comment is important: *exempt from the consent gate* is not *exempt from authentication*. Each of those handlers still checks identity.

**L18-L20: what it knows.** The proxy only checks whether a `qf_session` cookie **exists** (`cookies.has`). It doesn't decrypt it. That's deliberate: decrypting and checking `session_version` needs a database read the route will do anyway. The proxy's job is the consent policy, not identity.

**L23-L27: the under-13 block.** If the consent token says `eligible: false`, everything except Quran text is refused. The token is signed, so a child can't flip it client-side, though clearing cookies resets it (no age gate on the web can stop that; the legal requirement is to not *knowingly* collect children's data).

**L28-L31: the consent gate.** Signed-in users, and anyone starting a sign-in, need a consent receipt that exists in the database and hasn't been withdrawn (`getConsentReceipt`, lesson 6.6). Guests aren't asked, because a guest is a random name with no personal data.

**L32-L34: fail closed.** If verifying consent throws (database down), the answer is 503, not "let it through." Compare with fail-open, which would turn a database outage into a privacy violation.

**L8, L36-L37: caching.** Every API response gets `Cache-Control: private, no-store, max-age=0`. A response with someone's player data must never be stored by a shared cache (a CDN or corporate proxy) and served to someone else.

## Concept: validate input at the boundary

Everything in a request is attacker-controlled: body, query string, headers, cookies, path segments. TypeScript types don't help at runtime; `request.json() as { game_id?: string }` is a promise *you* make, not a check. So routes check what they receive before using it.

Patterns in the repo:

```ts
// 1. Never crash on a bad body: catch and treat as missing
const body = await request.json().catch(() => null);                  // most routes

// 2. Required fields
if (!body?.game_id || !body.round_id) return 400;                     // submit-answer L21-L23

// 3. Exact values for consequential actions
if (body?.confirmation !== "DELETE") return 400;                      // privacy/delete L9
if (body?.eligible !== true || body?.religiousData !== true ...) return 400;   // privacy/consent L30-L32

// 4. Shape checks on decoded tokens
if (typeof token?.playerId !== "string") return null;                 // guest-session L8

// 5. Allow-lists for URLs
body.redirect_to.startsWith("/") && !body.redirect_to.startsWith("//") && !body.redirect_to.includes("\\")  // login L46

// 6. Length limits before the database
input.subject.length > 512                                            // deletion.ts L15
```

Pattern 3 is worth a second look: `!== true` instead of a truthy check. `"false"` (a string) is truthy, so `if (!body.eligible)` would accept `{ eligible: "false" }` as consent. Strict comparison means only the literal JSON `true` counts.

The repo doesn't use a schema library like Zod. Each route checks by hand, which works but is easy to forget. Module 09's capstone discusses whether to introduce one.

### Injection

**SQL injection** is when user input becomes part of SQL text. supabase-js never builds SQL; it sends structured PostgREST requests, and PostgREST parameterizes. The one place the repo builds a PostgREST query string by hand, [`user-profile.ts` L47](../../src/lib/qf-user/user-profile.ts#L47), wraps values in `encodeURIComponent` so a `sub` containing `&` or `,` can't add filters. The PL/pgSQL functions take typed parameters (`uuid`, `text`) and never use `execute` with concatenated strings.

**HTML injection (XSS)** is when user-controlled text is rendered as HTML. React escapes everything you put in `{}` by default, so `<p>{player.display_name}</p>` is safe even if the name is `<script>...`. The escape hatch is `dangerouslySetInnerHTML`, and the repo uses it twice:

- [`FlashcardReview.tsx` L436](../../src/components/flashcard/FlashcardReview.tsx#L436) renders a Hans Wehr dictionary entry through `DOMPurify.sanitize(...)`, which strips scripts and event handlers.
- [`VerseDisplay.tsx` L78](../../src/components/quran/VerseDisplay.tsx#L78) renders a QF translation with only footnote markers removed, **not** sanitized.

The second is a **trust decision**: translation HTML comes from Quran Foundation's API, which the app treats as trusted. Exercise 6.5.5 asks you to weigh that.

## Concept: error messages are an information channel

An error message sent to the browser can reveal internals: table names, SQL fragments, upstream URLs, configuration ("Missing QF_CLIENT_SECRET"). The repo's rule is in [`src/lib/public-error.ts`](../../src/lib/public-error.ts): only an error **deliberately written for the user** (a `PublicError`) may reach the client; anything else is logged on the server and replaced with a generic message.

```ts
export function clientErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof PublicError) return error.message;
  console.error(fallback, error);
  return fallback;
}
```

The flashcard routes use it consistently (`grep -rn clientErrorMessage src/app/api`). Not every route does. Two that send raw `error.message` to the browser:

- [`login/route.ts` L70-L76](../../src/app/api/auth/qf/login/route.ts#L70-L76): a missing environment variable would answer `{"error":"Missing QF_CLIENT_ID."}`.
- [`submit-answer/route.ts` L37-L41](../../src/app/api/multiplayer/submit-answer/route.ts#L37-L41) and the other multiplayer routes: whatever the Edge Function or `invokeSupabaseEdgeFunction` threw.

Neither leaks a secret's *value*, but both are inconsistent with the rule. Finding and judging such gaps is exactly the skill this module is for (exercise 6.5.4).

## Concept: secrets and what the browser can see

| Variable | Where it may live | If leaked |
|---|---|---|
| `QF_CLIENT_SECRET` | Next.js server | someone can exchange codes as Quran Arena |
| `QF_SESSION_SECRET` | Next.js server | someone can forge sessions, guest and consent tokens for any player |
| `SUPABASE_SERVICE_ROLE_KEY` | Next.js server, Edge Functions | full read/write/delete of the database |
| `MULTIPLAYER_SERVER_SECRET` | Next.js server, Edge Functions | someone can call Edge Functions as any player |
| `NEXT_PUBLIC_SUPABASE_URL`, `..._ANON_KEY`, `NEXT_PUBLIC_APP_URL` | **the browser bundle** | nothing, by design (anon has no grants, Module 05) |

Two mechanisms keep the first four out of the browser:

1. **The `NEXT_PUBLIC_` prefix.** Next.js inlines only variables with that prefix into client JavaScript. `process.env.QF_SESSION_SECRET` in a client component is simply `undefined`. Never give a secret that prefix.
2. **`import "server-only"`.** 28 files under `src/` start with it (`grep -rln 'import "server-only"' src`). If a client component imports one of them, even indirectly, the **build fails**. That turns "I accidentally imported the admin Supabase client into a component" from a silent leak into a compile error.

Secrets live in `.env.local` locally (git-ignored; [`.env.example`](../../.env.example) documents the names with empty values) and in Vercel's and Supabase's dashboards in production. Never commit one; if you do, rotate it, because git history is forever and GitHub is scanned by bots within minutes.

## What's not here

A complete review notes what's missing as well as what's present. [`next.config.ts`](../../next.config.ts) sets no security headers: no `Content-Security-Policy` (would limit damage from any XSS), no `frame-ancestors`/`X-Frame-Options` (clickjacking), no `Strict-Transport-Security` (Vercel serves HTTPS, but HSTS tells browsers to never try HTTP). There's also no rate limiting on routes like guest creation. None of these is a vulnerability by itself; each is a layer that isn't there. Module 09 lists them as capstone candidates.

## Exercises

**6.5.1** With the dev server running:

```bash
curl -i -X POST http://localhost:3000/api/privacy/consent -H "Content-Type: application/json" -d '{"eligible":true}'
curl -i -X POST http://localhost:3000/api/privacy/consent -H "Origin: https://evil.example" -H "Content-Type: application/json" -d '{"eligible":true}'
curl -i -X POST http://localhost:3000/api/privacy/consent -H "Origin: http://localhost:3000" -H "Content-Type: application/json" -d '{"eligible":true}'
```

Explain each status code and the line that produced it.

**6.5.2** `GET /api/auth/qf/logout` changes state (clears cookies). The proxy lets GETs through without an Origin check, and `SameSite=Lax` cookies are sent on top-level navigations. Can `evil.example` sign you out? How? How bad is that, and would you change it? (This is called *logout CSRF*.)

**6.5.3** A teammate proposes "simplifying" the proxy by changing L9 to `if (!safeMethod && request.headers.get("origin") && !sameOrigin(request))`. Explain why this is worse, with a concrete request that gets through.

**6.5.4** Fix, in a scratch branch, the two error leaks above using `clientErrorMessage`. For the multiplayer routes, note that some edge-function errors *are* meant for users ("Room is full"). How does `PublicError`'s `status` and `code`, and the `FAILURES` map in `supabase/functions/_shared/multiplayer-rpc.ts`, help you keep those while hiding the rest?

**6.5.5** Make the case for and against sanitizing QF translation HTML in `VerseDisplay.tsx`. What would an attacker need to control to exploit it? What does it cost to add `DOMPurify.sanitize` there?

**6.5.6** Write the `Content-Security-Policy` you'd start with for this app. List every external origin it would have to allow (look for `fetch(` to other hosts, audio sources, images, fonts and analytics). What breaks if you get it wrong?

**6.5.7** Search for any `NEXT_PUBLIC_` variable that shouldn't be public, and any server-only module imported from a `"use client"` file. Describe how you searched.

**6.5.8** Code that builds *code* from strings is an injection risk even when it isn't SQL. Read [`src/lib/corpus/qutrub-integration.ts`](../../src/lib/corpus/qutrub-integration.ts) L49-L65, which writes a Python script with a root string interpolated into it and runs it. Who controls `root`? (Find the callers: it's only reached from `scripts/build-lexical-db.ts`.) What could a malicious value do? Is the risk acceptable given who runs this code, and how would you make it safe regardless?

---

Next: [6.6 Privacy: consent, export, deletion and retention](06-privacy.md)
