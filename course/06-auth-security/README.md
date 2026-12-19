# Module 06: Auth, security and privacy

This module answers three questions about every request that reaches the app:

1. **Who is this?** A signed-in Quran.com user, a guest, or nobody. (Authentication.)
2. **May they do this?** (Authorization, plus the cross-site and consent checks that run before any handler.)
3. **What do we keep about them, for how long, and how do they get it back or erase it?** (Privacy.)

It is the module where small details matter most. A missing `!` or a check in the wrong order is the difference between a working sign-in and someone else's account. So the lessons go through the real files line by line, and the exercises ask you to attack the code as well as read it.

```mermaid
flowchart TD
    B["Browser request<br/>cookies: qf_session, qf_id_token,<br/>quranarena_guest_session, quranarena_privacy"] --> P
    subgraph Server["Next.js server"]
        P["src/proxy.ts<br/>1. same-origin check for POST/PUT/DELETE<br/>2. under-13 block<br/>3. consent receipt for signed-in users"]
        P --> H["Route handler<br/>src/app/api/**/route.ts"]
        H --> R["resolvePlayerSession()<br/>src/lib/multiplayer/resolve-player.ts"]
        R --> S["getUsableAccount()<br/>qf-user/session.ts<br/>decrypt cookie, check session_version,<br/>refresh tokens if near expiry"]
        R --> G["getGuestPlayer()<br/>verify signed guest token,<br/>24 h inactivity limit"]
    end
    S <--> QF["Quran Foundation<br/>OAuth2 / OIDC server"]
    S --> DB[("Supabase<br/>players.session_version")]
    G --> DB
```

## Lessons

1. [HTTP, cookies and sessions](01-http-cookies-sessions.md)
2. [OAuth 2.0, OpenID Connect and PKCE: the Quran.com sign-in](02-oauth-oidc-pkce.md)
3. [The encrypted session cookie and token refresh](03-session-cookie-and-refresh.md)
4. [Guests, player resolution and server-to-server trust](04-guests-and-trust.md)
5. [The request gate: CSRF, consent, validation, errors and secrets](05-request-gate.md)
6. [Privacy: consent, export, deletion and retention](06-privacy.md)
7. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

## Your crypto lab

The module comes with [`tools/crypto-lab.mjs`](tools/crypto-lab.mjs), a dependency-free script that reproduces the app's cryptography with the same Web Crypto calls: PKCE generation, the AES-GCM session cookie, and HS256 JWTs written out by hand. Run it from the repo root:

```bash
node course/06-auth-security/tools/crypto-lab.mjs pkce
node course/06-auth-security/tools/crypto-lab.mjs tamper
```

Every lesson has exercises that use it.

## Vocabulary you'll meet

| Term | Meaning here |
|---|---|
| Authentication (authn) | proving who the caller is |
| Authorization (authz) | deciding what that caller may do |
| Session | the server's memory that "this browser is player X", carried in a cookie |
| Token | a string that proves something: an access token (may call QF APIs), a refresh token (may get new access tokens), an ID token (who the user is) |
| JWT | JSON Web Token: `header.payload.signature`, base64url-encoded |
| Secret | a value only the server knows, from an environment variable (`QF_SESSION_SECRET`, `QF_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `MULTIPLAYER_SERVER_SECRET`) |
| Threat model | the list of who might attack, what they can do, and what we protect |

---

Start: [6.1 HTTP, cookies and sessions](01-http-cookies-sessions.md)
