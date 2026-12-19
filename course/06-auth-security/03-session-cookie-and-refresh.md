# 6.3 The encrypted session cookie and token refresh

The session cookie holds an access token and a refresh token. Anyone who can read them can act as the user on Quran.com. So the cookie is **encrypted**, and the code that keeps it alive has to handle refresh tokens that work exactly once. This lesson reads [`src/lib/qf-user/session.ts`](../../src/lib/qf-user/session.ts) top to bottom; it's the most security-critical file in the repo.

## Concept: encoding, hashing, signing, encrypting

These four get mixed up constantly. They are different tools.

| Operation | Reversible? | Needs a key? | Gives you | Example in repo |
|---|---|---|---|---|
| **Encoding** (base64url) | yes, by anyone | no | bytes as safe text | `toBase64Url` |
| **Hashing** (SHA-256) | no | no | a fixed-size fingerprint; same input, same output | PKCE challenge, AES key derivation |
| **Signing** (HMAC, RSA, ECDSA) | the data stays readable | yes | proof the data came from the key holder and wasn't changed | guest and consent JWTs, QF's ID token |
| **Encrypting** (AES-GCM) | only with the key | yes | secrecy; with GCM, also tamper detection | `qf_session`, `qf_id_token`, `qf_login_txn` |

The rule for choosing: **sign** when the data may be seen but must not be forged; **encrypt** when the data must not be seen either.

- The guest cookie is `{ playerId }`. Seeing your own player id is harmless. Forging someone else's is the danger. So: signed.
- The session cookie contains a refresh token. Seeing it is the danger. So: encrypted.

Try decoding a signed token: `node course/06-auth-security/tools/crypto-lab.mjs jwt-sign '{"playerId":"p1"}' guest 60`, then `jwt-decode` it. The payload is plain JSON to anyone. Now `seal` the same JSON and try to read it. You can't.

## Concept: AES-GCM

**AES** is a symmetric cipher: the same key encrypts and decrypts. **GCM** (Galois/Counter Mode) is a way of using AES that is *authenticated encryption*: along with the ciphertext it produces a 16-byte **authentication tag**. Decryption recomputes the tag and fails if a single bit of the ciphertext, the tag or the IV changed. You get secrecy **and** integrity from one operation.

GCM needs a fresh **IV** (initialization vector, also called a nonce) for every encryption under the same key. It doesn't have to be secret, but it **must never repeat** with the same key: reusing an IV in GCM leaks the XOR of the two plaintexts and lets an attacker forge tags. A random 12-byte IV makes a repeat astronomically unlikely for any realistic number of cookies.

## The code: sealing a cookie

[session.ts L42-L57](../../src/lib/qf-user/session.ts#L42-L57):

```ts
async function getAesKey() {
  const secret = getQfSessionSecret();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptValue<T>(value: T): Promise<string> {
  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  return toBase64Url(payload);
}
```

Line by line:

1. The key is `SHA-256(QF_SESSION_SECRET)`: 32 bytes, so AES-256. Hashing turns a secret string of any length into exactly the 32 bytes AES needs.
2. `importKey(..., false, ...)`: the `false` means "not extractable"; the key object can't be exported back to bytes.
3. A random 12-byte IV per cookie.
4. The value is serialized to JSON, then to UTF-8 bytes.
5. `crypto.subtle.encrypt` returns ciphertext **with the 16-byte tag appended** (Web Crypto does that automatically).
6. The cookie value is `base64url(IV ‖ ciphertext ‖ tag)`. The IV travels with the data because decryption needs it.

```mermaid
flowchart LR
    S["QF_SESSION_SECRET"] -- SHA-256 --> K["256-bit AES key"]
    J["session object"] -- "JSON.stringify,<br/>UTF-8" --> P["plaintext bytes"]
    R["12 random bytes"] --> IV["IV"]
    K & P & IV --> E["AES-GCM encrypt"]
    E --> C["ciphertext + 16-byte tag"]
    IV --> CAT["IV ‖ ciphertext ‖ tag"]
    C --> CAT
    CAT -- base64url --> V["cookie value"]
```

Decryption at L59-L74 reverses it: split off the first 12 bytes as the IV, decrypt the rest. **Any** failure (bad base64, wrong key, a flipped bit, bad JSON) lands in `catch` and returns `null`, which callers treat as "no session". The code never tells the client *why* a cookie was rejected.

Run `node course/06-auth-security/tools/crypto-lab.mjs tamper` to watch a one-bit change turn a valid session into `null`.

### A note on key derivation

Hashing a password with one SHA-256 would be weak (fast to brute-force). It's acceptable here only because `QF_SESSION_SECRET` should be a long **random** value, not a human password. A purpose-built key-derivation function (HKDF) would be the textbook choice, especially since the same secret is also used directly as the HMAC key for the privacy JWTs ([tokens.ts L11-L15](../../src/lib/privacy/tokens.ts#L11-L15)). Using one secret for two algorithms is called **key reuse**; it isn't exploitable here that anyone knows of, but separate derived keys would be cleaner. Checkpoint question material.

### Rotating the secret

Change `QF_SESSION_SECRET` and every existing cookie fails to decrypt: every user is signed out, and every guest and consent token fails verification. That is also the emergency "sign everyone out" button if the secret leaks. Try it: `seal` with the default secret, then `LAB_SECRET=other node ... open <value>`.

## Reading the session

[`readSessionCookie`, L136-L153](../../src/lib/qf-user/session.ts#L136-L153):

1. Decrypt `qf_session`. If missing or invalid: `null`.
2. Get the ID token, either from inside the old single-cookie shape (`"id_token" in stored`, kept for users who signed in before the split) or from `qf_id_token`.
3. **L151**: reject if `issued_at` is missing, in the future, or older than 14 days. The cookie's `Max-Age` already asks the browser to delete it at 14 days, but browsers can't be trusted to: a stolen cookie can be replayed by a script forever. The server enforces the lifetime itself from a timestamp it sealed.

Note that refreshing does **not** reset `issued_at` (L231). A session can be refreshed many times but always dies 14 days after the original sign-in. That's an **absolute timeout**.

## Concept: refresh tokens and rotation

Access tokens are short-lived so that a leaked one expires soon. The refresh token gets new ones. QF **rotates** refresh tokens: every successful refresh returns a new refresh token and invalidates the old one. If an old one is presented again, QF assumes theft (**reuse detection**) and rejects it with `invalid_grant`, often revoking the whole token family.

Rotation is great for security and nasty for web apps, because browsers send requests **in parallel**. Picture a page that fires three API calls at the moment the access token is about to expire:

```mermaid
sequenceDiagram
    participant B as Browser (refresh token R1)
    participant S as Server
    participant QF as QF token endpoint
    par three requests at once
        B->>S: req A (cookie: R1)
        B->>S: req B (cookie: R1)
        B->>S: req C (cookie: R1)
    end
    S->>QF: refresh with R1 (for A)
    QF-->>S: new tokens, R2. R1 is now spent
    S->>QF: refresh with R1 (for B)
    QF-->>S: 400 invalid_grant (reuse!)
    S-->>B: A: Set-Cookie R2
    S-->>B: B: clear cookies, signed out
    Note over B: whichever response arrives last wins.<br/>The user may be signed out for no reason.
```

This was a real bug in the app, labelled **H2** in the code comments (from a security audit). The fix has three parts.

### Part 1: decide when to refresh

`isSessionRefreshNeeded` (L155-L157) is true when the access token expires within 5 minutes (`REFRESH_WINDOW_MS`). Refreshing a little early leaves room for retries.

### Part 2: share one refresh between concurrent requests

[`refreshOnce`, L246-L289](../../src/lib/qf-user/session.ts#L246-L289) keeps a `Map` from refresh token to a **pending promise**:

```ts
const existing = sharedRefreshes.get(key);
if (existing?.identity === identity) return existing.result;   // join the refresh already running
if (existing) return refreshSession(session, player);          // same token, different session: let QF decide
const entry = { identity, result: refreshSession(session, player), expiresAt: now + REFRESH_PENDING_MAX_MS };
sharedRefreshes.set(key, entry);
```

Requests B and C find A's promise in the map and `await` the same result: one call to QF, three requests get R2. A promise can be awaited any number of times, so storing the *promise* (not its result) lets later callers join work that is still running. This "shared in-flight promise" pattern is covered in lesson 1.5.

The subtleties the comments at L246-L257 spell out:

- **Shared only briefly.** After a refresh finishes, its result is shared for 5 seconds (`REFRESH_REUSE_MS`), just long enough for requests the browser already had in flight. After that, someone presenting R1 is sent to QF, which rejects it. Otherwise a thief replaying an old cookie would be handed fresh tokens by our own cache, defeating QF's reuse detection.
- **Only for the same session.** `identity` is `[player_id, session_version, sub]`. A different session that somehow holds the same token string doesn't get these tokens.
- **Failures aren't cached.** On rejection the entry is deleted, so the next request retries.
- **Per process only.** The map lives in one server instance's memory. Two requests landing on two Vercel instances can still race. The fix reduces the problem a lot; it can't remove it without shared storage.

### Part 3: tell definitive failures from transient ones

[oidc.ts L92-L104](../../src/lib/qf-user/oidc.ts#L92-L104) sorts QF's answers:

- **4xx except 408 and 429** → `QfRefreshRejectedError`. The token is dead; retrying can't help.
- **network error, timeout, 5xx, 408, 429** → plain `Error`. Might work in a moment.

[`getUsableAccount`, L336-L369](../../src/lib/qf-user/session.ts#L336-L369) acts on that:

```mermaid
flowchart TD
    A["readSessionCookie()"] -->|null| N1["return null<br/>(not signed in)"]
    A --> B["read players row"]
    B -->|DB error| T1["throw → route answers 503<br/>cookies kept"]
    B -->|"missing, or session_version differs"| C1["clear cookies, return null"]
    B --> D{"access token expires<br/>within 5 min?"}
    D -->|no| OK["return session, player"]
    D -->|yes| E["refreshOnce()"]
    E -->|success| W["writeSessionCookie(new tokens)<br/>return refreshed"]
    E -->|"QfRefreshRejectedError<br/>or no refresh token<br/>or version changed"| C2["clear cookies, return null"]
    E -->|transient error| F{"old access token<br/>still valid?"}
    F -->|yes| OK2["return the old session<br/>(next request retries)"]
    F -->|no| T2["throw QfSessionUnavailableError<br/>→ 503, cookies kept"]
```

The principle: **only sign the user out when you're sure the session is over.** A QF outage should produce "please try again," not a forced sign-out that loses unsynced work.

### Check before you spend

[`refreshSession` L212-L244](../../src/lib/qf-user/session.ts#L212-L244) checks the `session_version` **before** calling QF (L217). The comment at L207-L211 explains: once QF rotates the token, the old one is gone. If the code refreshed first and *then* discovered the session had been invalidated, it would have burned a refresh token for nothing. Order of operations matters when a step can't be undone.

It also refuses to throw away rotated tokens if the new ID token can't be verified (L223-L228); it keeps the previously verified profile instead. Same reasoning: the new refresh token is the only valid one now.

## How this is tested

[`src/lib/qf-user/session-refresh.test.ts`](../../src/lib/qf-user/session-refresh.test.ts) runs the real session code against a **fake QF token endpoint** that rotates tokens with no grace period, with modes for network failure, 5xx, 408, 429 and 401 (L20). You'll learn how that harness works in Module 08. Reading the test names now is a good way to check your understanding of this lesson.

## Exercises

**6.3.1** In `misc/course-playground/`, write `seal.mjs` that imports nothing and reimplements `encryptValue`/`decryptValue` from memory. Check it against the lab: a value sealed by your script should open with `crypto-lab.mjs open` when both use the same secret.

**6.3.2** Explain what would go wrong, concretely, if the IV were a constant `new Uint8Array(12)` (all zeros). Who could exploit it, and what would they need?

**6.3.3** A session was created on December 1 and refreshed every hour since. On what date does `readSessionCookie` reject it? Which line decides, and which line keeps `issued_at` from moving?

**6.3.4** Draw your own sequence diagram for three parallel requests **with** `refreshOnce`, on one server instance. Then draw it for two requests that land on two different instances. What does the user see in the second case?

**6.3.5** For each QF response, say whether the user stays signed in, and which line decides: `200`, `400 invalid_grant`, `401`, `408`, `429`, `500`, `503`, network timeout after 15 s. For the transient ones, does the answer depend on anything else?

**6.3.6** Why does `refreshOnce` compare `identity` instead of just the token string? Construct the situation the comment at L278 is guarding against.

**6.3.7** `QF_SESSION_SECRET` leaks in a screenshot. List, in order, what an operator must do, what users will notice, and which data in the database (if any) needs changing. (Hint: there is a reason `reapply_privacy_erasures` in migration 010 bumps every `session_version`.)

---

Next: [6.4 Guests, player resolution and server-to-server trust](04-guests-and-trust.md)
