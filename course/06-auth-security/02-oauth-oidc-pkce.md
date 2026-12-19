# 6.2 OAuth 2.0, OpenID Connect and PKCE: the Quran.com sign-in

Quran Arena has no passwords. Users sign in with their Quran.com account, run by the **Quran Foundation** (QF). The protocol that makes this work is OAuth 2.0 with OpenID Connect on top, protected by PKCE. This lesson explains the protocol from first principles, then walks the exact code path from the "Sign in" button to the session cookie.

## Concept: the problem OAuth solves

Quran Arena wants two things from Quran.com:

1. **Identity:** "this visitor is Quran.com user `sub=abc123`, named Fatima."
2. **Delegated access:** permission to call Quran.com APIs as that user (read and write their bookmarks).

The naive way is to ask for the user's Quran.com password. That's terrible: Quran Arena could do anything with it, keep it forever, and leak it. OAuth instead has the user sign in **on Quran.com's own site**, approve what Quran Arena asked for, and be sent back with a short code that Quran Arena exchanges for **tokens**. Quran Arena never sees the password.

### The four roles

| OAuth role | Here |
|---|---|
| Resource owner | the user |
| Client | Quran Arena's server (it has a `client_id` and a `client_secret`) |
| Authorization server | `https://oauth2.quran.foundation` (or `prelive-oauth2...` in testing) |
| Resource server | `https://apis.quran.foundation` (bookmarks, profile) |

The environment is chosen in [`src/lib/qf-user/config.ts` L30-L40](../../src/lib/qf-user/config.ts#L30-L40). Note it **defaults to prelive** if `QF_ENV` isn't set exactly to `production`.

### The three tokens

| Token | Format | Purpose | Lifetime |
|---|---|---|---|
| **Access token** | opaque string to us | sent to QF APIs as `x-auth-token` ([user-api.ts L66-L67](../../src/lib/qf-user/user-api.ts#L66-L67)) | short (minutes to an hour; `expires_in` says) |
| **Refresh token** | opaque | traded at the token endpoint for a new access token | long; **rotated** on every use |
| **ID token** | JWT, signed by QF | says who the user is; only Quran Arena reads it | short, but we keep the verified claims |

The access and refresh tokens come from OAuth 2.0. The ID token is what **OpenID Connect (OIDC)** adds: OAuth alone only grants access, OIDC adds a standard, verifiable statement of identity.

### Scopes

A scope is a named permission the client asks for. [config.ts L101-L106](../../src/lib/qf-user/config.ts#L101-L106):

```ts
export function getQfRequestedScopes(bookmarks = false): string {
  const bookmarkScopes = bookmarks
    ? ["bookmark", ...(isQfCollectionScopeEnabled() ? ["collection"] : [])]
    : [];
  return ["openid", "offline_access", "user", ...bookmarkScopes].join(" ");
}
```

- `openid`: "this is an OIDC login; give me an ID token."
- `offline_access`: "give me a refresh token," so the session can outlive the access token.
- `user`: read the profile.
- `bookmark` (only if the user ticks the box), `collection` (only if the operator enabled it, because QF rejects the whole sign-in with `invalid_scope` if the client asks for an unapproved scope; see the comment at L94-L96).

Asking for the least you need is the **principle of least privilege**.

### The discovery document

Instead of hard-coding QF's endpoint URLs, the server fetches `https://<issuer>/.well-known/openid-configuration`, a standard JSON document listing `authorization_endpoint`, `token_endpoint`, `jwks_uri`, `end_session_endpoint` and `revocation_endpoint`. See [config.ts L116-L135](../../src/lib/qf-user/config.ts#L116-L135). It's cached in a module variable (`discoveryCache`, L17) for the life of the server instance and fetched with a 15-second timeout so a slow QF can't hang a request forever.

## Concept: the authorization code flow

```mermaid
sequenceDiagram
    autonumber
    participant U as User's browser
    participant L as /login page<br/>LoginPageClient.tsx
    participant A as POST /api/auth/qf/login
    participant QF as Quran Foundation<br/>authorization server
    participant C as GET /api/auth/callback
    U->>L: click "Sign in with Quran.com"
    L->>L: state, nonce, code_verifier = random<br/>code_challenge = SHA256(code_verifier)
    L->>A: { state, nonce, code_verifier, code_challenge, redirect_to }
    A->>A: validate, build authorize URL<br/>Set-Cookie qf_login_txn (encrypted, 15 min)
    A-->>L: { authorizationUrl }
    L->>QF: browser navigates to authorize URL<br/>(client_id, redirect_uri, scope, state, nonce, code_challenge)
    QF->>U: Quran.com sign-in and consent screen
    U->>QF: signs in, approves
    QF-->>U: 302 to /api/auth/callback?code=...&state=...
    U->>C: GET callback (browser sends qf_login_txn cookie)
    C->>C: decrypt txn, check state matches
    C->>QF: POST token endpoint (code, code_verifier, client_id:secret)
    QF-->>C: access_token, refresh_token, id_token
    C->>QF: fetch JWKS (QF public keys)
    C->>C: verify id_token signature, issuer, audience, nonce
    C->>C: upsert players row, attach consent receipt
    C-->>U: 302 to redirect_to<br/>Set-Cookie qf_session, qf_id_token; clear qf_login_txn
```

The key idea: the browser only ever carries the **code** (step 9). The code is useless alone, because exchanging it (step 12) requires the `client_secret`, which only the server knows, **and** the `code_verifier`.

## The code, step by step

### Steps 1-3: the login page

[`src/app/login/LoginPageClient.tsx` L52-L99](../../src/app/login/LoginPageClient.tsx#L52-L99). First it makes sure consent is recorded (L57-L60), because the proxy refuses to start a sign-in without it (lesson 6.5). Then:

```ts
const state = createRandomString();
const nonce = createRandomString();
const codeVerifier = createRandomString(64);
const codeChallenge = await createPkceChallenge(codeVerifier);
```

These helpers are all of [`src/lib/qf-user/pkce.ts`](../../src/lib/qf-user/pkce.ts): 32 or 64 random bytes from `crypto.getRandomValues` (a cryptographically secure generator, unlike `Math.random`), base64url-encoded, and SHA-256 for the challenge.

### Steps 4-5: the login route

[`src/app/api/auth/qf/login/route.ts`](../../src/app/api/auth/qf/login/route.ts):

- **L15-L24**: if the request came to a different origin than `APP_URL` (say a Vercel preview URL), answer 409 with the right login URL. The transaction cookie is set on *this* origin, and QF will redirect to the *registered* callback origin; if they differ, the callback can't read the cookie. The page follows the `loginUrl` (LoginPageClient L86-L89).
- **L37-L42**: all four PKCE/OIDC values must be present.
- **L45-L46**: `redirect_to` must be a same-site path. It must start with `/` but not `//` and contain no backslash. Why? `//evil.example` is a *protocol-relative URL*: `new URL("//evil.example", base)` is `https://evil.example/`. Without this check, an attacker could send a victim a sign-in link that ends on a phishing page after a real Quran.com login. That bug is called an **open redirect**.
- **L48-L57**: build the authorize URL with `response_type=code`, the callback as `redirect_uri`, and `code_challenge_method=S256`.
- **L60-L67**: store `state`, `nonce`, `code_verifier`, `scopes` and `redirect_to` in the encrypted `qf_login_txn` cookie.

Notice the verifier travels browser → server once, then lives in an encrypted cookie the browser can't read. It's never in a URL.

### Steps 9-11: back at the callback

[`src/app/api/auth/callback/route.ts`](../../src/app/api/auth/callback/route.ts):

- **L25-L30**: QF may come back with `?error=access_denied` (user clicked cancel). Show it on `/login`.
- **L36-L39**: no transaction cookie means the 15 minutes passed or the browser never started here.
- **L41-L45**: **state check.** `state` in the URL must equal `state` in the cookie.

### Why `state`?

Without it, an attacker can do **login CSRF**: start a sign-in with *their own* Quran.com account, stop at the callback URL with *their* code, and trick you into opening that URL. Your browser would complete the login and you'd be signed into the attacker's account, saving your progress to it. `state` ties the callback to a sign-in **your browser started**, because only your browser holds the matching `qf_login_txn` cookie.

### Steps 12-13: exchanging the code

[`src/lib/qf-user/oidc.ts` L17-L51](../../src/lib/qf-user/oidc.ts#L17-L51) POSTs to the token endpoint with `grant_type=authorization_code`, the code, the same `redirect_uri`, and the `code_verifier`. It authenticates as the client with HTTP Basic auth (`base64(client_id:client_secret)`, L13-L15).

### Why PKCE when there's already a client secret?

PKCE (Proof Key for Code Exchange, RFC 7636, pronounced "pixie") was invented for apps that **can't** keep a secret (mobile, single-page). The OAuth 2.1 draft and current best practice require it for every client anyway, because it also stops **authorization code injection**: if a code leaks (browser history, a log, a malicious extension), it can't be redeemed without the verifier. The server sent only `SHA256(verifier)` to QF in step 6; SHA-256 can't be reversed, so seeing the challenge doesn't reveal the verifier. At step 12 QF hashes the verifier it receives and compares.

```mermaid
flowchart LR
    V["code_verifier<br/>(64 random bytes,<br/>kept secret)"] -- "SHA-256" --> CH["code_challenge<br/>(sent in the authorize URL,<br/>public)"]
    V -. "sent only at token exchange,<br/>server to QF" .-> QF["QF recomputes SHA-256<br/>and compares"]
    CH --> QF
```

### Steps 14-15: verifying the ID token

[oidc.ts L115-L141](../../src/lib/qf-user/oidc.ts#L115-L141):

```ts
const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri));
const { payload } = await jwtVerify(idToken, jwks, { issuer, audience: clientId });
...
if (nonce && claims.nonce !== nonce) throw new Error("Returned id_token nonce did not match ...");
```

A JWT is three base64url parts: header, payload, signature. QF signs ID tokens with a **private key**; the matching **public keys** are published at `jwks_uri` (a JSON Web Key Set). `jose`'s `jwtVerify` checks, in order:

1. the signature is valid for one of QF's public keys (so QF issued it, and nobody changed a byte);
2. `iss` equals QF's issuer (not some other identity provider);
3. `aud` equals our `client_id` (the token was issued **for Quran Arena**, not for another app that might replay it to us);
4. `exp` is in the future.

Then the app checks the **nonce**: the random value from step 2, which QF copies into the ID token. It proves this ID token was minted for *this* sign-in attempt and not replayed from an earlier one.

`state` vs `nonce`, since they look alike: `state` protects the **redirect** (browser to callback), `nonce` protects the **ID token** (QF to server). Both are bound to the encrypted transaction cookie.

### Step 16: creating the player and session

[`createSessionFromTokenResponse`, session.ts L159-L183](../../src/lib/qf-user/session.ts#L159-L183) verifies the ID token, calls `upsertPlayerFromQfUser` (find the `players` row by `quran_foundation_uid = sub` or create it; [user-profile.ts L72](../../src/lib/qf-user/user-profile.ts#L72)), attaches the consent receipt (`attachConsent`, lesson 6.6; it **throws** if there's no valid consent, so the sign-in fails), and returns the session object. The callback writes it and clears the transaction cookie (callback L53-L60).

The player is keyed by `sub`, QF's stable user id, **never by email**. Emails change and can be reassigned; `sub` is permanent per issuer. Notice also L73 of user-profile.ts: if the name QF gives is just the email address, the display name becomes `"Player"`, so an email never leaks onto a public leaderboard.

## Signing out

[`src/app/api/auth/qf/logout/route.ts`](../../src/app/api/auth/qf/logout/route.ts) clears the three QF cookies and redirects to QF's `end_session_endpoint` with `id_token_hint`, so the user is also signed out of Quran.com's session (RP-initiated logout). The browser starts it from the `logout` callback in [`src/lib/hooks/useAuth.ts`](../../src/lib/hooks/useAuth.ts#L165), which first calls `forgetAccountSchedulerCopy()` ([browser-storage.ts L28-L30](../../src/lib/privacy/browser-storage.ts#L28-L30)) and then navigates with `window.location.href = "/api/auth/qf/logout"`. That navigation is a GET, which is why the route answers GET as well as POST. Clearing local data first means the next person on the device doesn't inherit the account's scheduler settings.

Sign-out doesn't bump `session_version`: it ends *this* browser's session. "Disconnect", which ends **all** of them, is in lesson 6.6.

## Development sign-in

[`src/app/api/auth/qf/dev-login/route.ts`](../../src/app/api/auth/qf/dev-login/route.ts) lets a developer become any linked player without QF. It's guarded by [`isDevAuthEnabled`](../../src/lib/qf-user/dev-auth.ts#L3-L5):

```ts
return process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_AUTH === "true";
```

Two independent conditions, both required. `GET` lists the 20 most recent players **with their emails** (L21-L30). Think about what that means if this ever ran on a deployed preview with real data (exercise 6.2.6).

## Exercises

**6.2.1** Run `node course/06-auth-security/tools/crypto-lab.mjs pkce`. Then verify the challenge yourself in `node`:

```js
const { createHash } = await import("node:crypto");
createHash("sha256").update("<paste verifier>").digest("base64url");
```

Does it equal the printed `code_challenge`? Why can't you go the other way?

**6.2.2** Open `https://prelive-oauth2.quran.foundation/.well-known/openid-configuration` in a browser. Find each endpoint the code uses and the field name in `QfOidcDiscoveryDocument` ([types.ts L1-L9](../../src/lib/qf-user/types.ts#L1-L9)). Which supported `code_challenge_methods` does it list?

**6.2.3** For each check below, describe the concrete attack that becomes possible if it's deleted. Be specific about who the attacker is and what they end up with.
- callback L41 `txn.state !== state`
- oidc.ts L124-L127 `audience: clientId`
- oidc.ts L131 the nonce comparison
- login route L46 the `//` check

**6.2.4** `LoginPageClient` also computes a safe path ([L47-L50](../../src/app/login/LoginPageClient.tsx#L47-L50)), but only checks `startsWith("/")`. Why is it fine that the client check is weaker than the server check? Which one is the real defense?

**6.2.5** In `oidc.ts`, `refreshAccessToken` has a timeout (L89) but `exchangeAuthorizationCode` (L33-L42) doesn't. Is that a problem? What would the user experience if QF's token endpoint hung during sign-in?

**6.2.6** List everything that would have to go wrong for the dev-login route to be usable on a deployed site. Then: Vercel preview deployments run with `NODE_ENV=production`. Does that fully protect them?

**6.2.7** The callback puts `error.message` into the `/login?error=` URL (L62-L66). Write down every message that could end up there. Is any of them sensitive? Compare with the rule in [`src/lib/public-error.ts`](../../src/lib/public-error.ts) (lesson 6.5).

---

Next: [6.3 The encrypted session cookie and token refresh](03-session-cookie-and-refresh.md)
