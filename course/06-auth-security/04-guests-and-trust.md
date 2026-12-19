# 6.4 Guests, player resolution and server-to-server trust

Multiplayer works without an account: anyone can open a room link and play as "Guest 4821". That means the server has to identify a person who never signed in, and trust has to flow from the browser, through Next.js, to the Supabase Edge Functions and the database. This lesson follows that chain.

## Concept: identity vs. account

Every player, signed-in or guest, is a row in `players` with a UUID. What differs is how a request **proves** it is that row:

| Kind | Proof in the request | Row marker |
|---|---|---|
| Account | `qf_session` cookie (encrypted, lesson 6.3) | `quran_foundation_uid` is set |
| Guest | `quranarena_guest_session` cookie (signed JWT) | `quran_foundation_uid` is null |

## Creating a guest

[`src/app/api/multiplayer/guest-token/route.ts`](../../src/app/api/multiplayer/guest-token/route.ts), `POST`:

```ts
if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });  // L11
let player = await getGuestPlayer();                                                               // L14
if (!player) {
  await signPrivacyToken("guest", {}, 1);                                                          // L16
  const result = await createAdminSupabaseClient().from("players")
    .insert({ display_name: `Guest ${Math.floor(1000 + Math.random() * 9000)}` })                   // L17-L19
    .select().single();
  ...
}
response.cookies.set(GUEST_COOKIE, await signPrivacyToken("guest", { playerId: player.id }, 604800), ...);  // L24-L25
response.cookies.set("qalamspace_guest_player_id", "", { ...COOKIE_OPTIONS, maxAge: 0 });               // L26
```

Things worth noticing:

- **L14: reuse.** If the browser already has a valid guest, it keeps it. Otherwise every page load would mint a new player.
- **L16 looks pointless**: it signs a token and throws it away. It's a **fail-fast check**. `signPrivacyToken` throws if `QF_SESSION_SECRET` isn't configured. Without this line, a misconfigured server would insert a player row and *then* fail to sign the cookie, leaving an orphan row on every attempt. Check the precondition before the side effect.
- **L18: `Math.random` is fine here.** The number is a display name, not a secret. Contrast with `crypto.getRandomValues` for state, nonce and PKCE in lesson 6.2. Use cryptographic randomness whenever guessing the value would help an attacker.
- **L26: killing a legacy cookie.** An old version identified guests with an **unsigned** cookie holding the raw player id. Anyone could set it to any id and become that player. The new code deletes it on sight, and [resolve-player.ts L18](../../src/lib/multiplayer/resolve-player.ts#L18) says so: *"Never trust a supplied player ID or the legacy unsigned cookie."*

### The guest token

[`src/lib/privacy/tokens.ts` L17-L30](../../src/lib/privacy/tokens.ts#L17-L30):

```ts
export async function signPrivacyToken(purpose: "consent" | "guest", data: Record<string, unknown>, seconds: number) {
  return new SignJWT(data).setProtectedHeader({ alg: "HS256" })
    .setIssuer("quranarena").setAudience(purpose).setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds).sign(signingKey());
}

export async function verifyPrivacyToken(raw: string | undefined, purpose: "consent" | "guest") {
  if (!raw) return null;
  try {
    return (await jwtVerify(raw, signingKey(), {
      algorithms: ["HS256"], issuer: "quranarena", audience: purpose,
    })).payload;
  } catch { return null; }
}
```

**HS256** is HMAC with SHA-256: a symmetric signature, the same secret signs and verifies. That's right when the same server does both. (QF's ID tokens use asymmetric signatures, RS256 or similar, because QF signs and *we* verify without knowing QF's private key.)

Two details that prevent classic JWT bugs:

- **`algorithms: ["HS256"]`.** A JWT's header names its own algorithm, and early libraries trusted it. Attackers sent `"alg": "none"` (no signature at all) and were accepted. Pinning the allowed algorithm closes that.
- **`audience: purpose`.** Guest and consent tokens are signed with the same key. Without the audience check, a consent token could be presented as a guest token. The lab shows the rejection: `jwt-verify <guest token> consent` gives `audience is guest, expected consent`. This is the **confused deputy** family of bugs: a valid credential used for a purpose it wasn't issued for.

The hand-written verifier in [`tools/crypto-lab.mjs`](tools/crypto-lab.mjs) does exactly these checks in order; read `jwtVerify` there next to `jose`'s options.

## Verifying a guest

[`src/lib/multiplayer/guest-session.ts`](../../src/lib/multiplayer/guest-session.ts):

```ts
const token = await verifyPrivacyToken((await cookies()).get(GUEST_COOKIE)?.value, "guest");      // L7
if (typeof token?.playerId !== "string") return null;                                            // L8
const { data, error } = await createAdminSupabaseClient().from("players")
  .select("*").eq("id", token.playerId).is("quran_foundation_uid", null).maybeSingle();          // L9-L10
if (error) throw new Error("Could not verify guest session.");
if (!data || Date.parse(data.last_active_at) <= Date.now() - 86400000) return null;              // L12
if (touch) {
  const result = await createAdminSupabaseClient().rpc("touch_guest_player", { target_player: data.id });
  ...
  if (!result.data) return null;
}
```

Three layers, each closing a different gap:

1. **Signature** (L7): the token was made by our server.
2. **`quran_foundation_uid is null`** (L10): a guest token can only resolve to a guest row. Even if a guest token somehow named an account's id, it couldn't sign in as that account.
3. **24-hour inactivity** (L12 and the `touch_guest_player` function): the JWT is valid for 7 days, but the *guest* expires after a day without activity. The cookie lifetime and the identity lifetime are separate on purpose; privacy cleanup (lesson 6.6) deletes idle guests, and the token alone must not keep a deleted guest alive.

`touch_guest_player` ([migration 010 L70-L77](../../supabase/migrations/010_privacy_lifecycle.sql#L70-L77)) only updates `last_active_at` **if the guest is still within 24 hours**, and returns whether it did:

```sql
update public.players set last_active_at=now()
  where id=target_player and quran_foundation_uid is null and last_active_at>now()-interval '24 hours';
return found;
```

Doing the check and the update in one statement means a guest that expired a millisecond ago can't be revived by a request racing the cleanup job. The cleanup function uses `for update skip locked` on the same rows (L79-L94). Same lesson as Module 05: put the condition in the `where` of the write.

## Resolving "who is playing"

[`src/lib/multiplayer/resolve-player.ts` L13-L21](../../src/lib/multiplayer/resolve-player.ts#L13-L21):

```ts
export async function resolvePlayerSession(cookieStore) {
  const session = await getUsableSession(cookieStore);
  if (session) return { playerId: session.player_id, session };
  const guest = await getGuestPlayer();
  return guest ? { playerId: guest.id, session: null } : null;
}
```

Account first, guest second, otherwise nobody. The comment at L7-L12 adds a rule: call this **once per request** and pass the result along. Calling `getUsableSession` twice could refresh twice with the same refresh token (lesson 6.3).

Now look at a route that uses it, [`src/app/api/multiplayer/submit-answer/route.ts`](../../src/app/api/multiplayer/submit-answer/route.ts):

```ts
const playerId = await resolvePlayerId(request, cookieCarrier.cookies);   // L7
...
const body = await request.json() as { game_id?, round_id?, answer_verse_key?, is_buzzer? };  // L12-L19
...
invokeSupabaseEdgeFunction("submit-answer", {
  game_id: body.game_id, round_id: body.round_id,
  player_id: playerId,                       // from the cookie, NOT from body
  answer_verse_key: body.answer_verse_key, is_buzzer: body.is_buzzer,
});
```

The body says *which game* and *what answer*. It never says *who*. The `player_id` comes from the server's own resolution. If a malicious client adds `"player_id": "<someone else>"` to the body, it's simply ignored, because the route never reads it. This is the single most important authorization pattern in the repo.

**But authentication isn't authorization.** Knowing the caller is player X doesn't mean X may answer in game G. That check happens later, in SQL: `mp_submit_answer` (migration 014, Module 05 lesson 5.5) returns `not_participant` if X isn't in the game. Authorization lives **next to the data**, inside the transaction that changes it.

## Server-to-server trust: Next.js → Edge Functions

The Edge Functions use the service-role key internally, so they can do anything to the database. And they're reachable on the internet at `https://<project>.supabase.co/functions/v1/submit-answer`. Who stops a stranger from calling them directly with any `player_id`?

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js route
    participant E as Edge Function (Deno)
    participant D as Postgres
    B->>N: POST /api/multiplayer/submit-answer<br/>(cookie)
    N->>N: resolvePlayerId from cookie
    N->>E: POST /functions/v1/submit-answer<br/>x-quranarena-server-secret: ••••<br/>{ player_id from cookie }
    E->>E: requireAppServer(): compare secret
    E->>D: rpc mp_submit_answer(...)
    D-->>E: result or failure code
    E-->>N: JSON
    N-->>B: JSON + cookie headers
    Note over B,E: A direct call from the browser or curl<br/>has no secret → 401
```

[`src/lib/multiplayer/server.ts` L20-L31](../../src/lib/multiplayer/server.ts#L20-L31) attaches `MULTIPLAYER_SERVER_SECRET` as a header and refuses to run if it's shorter than 32 characters. The function side is [`supabase/functions/_shared/server-auth.ts`](../../supabase/functions/_shared/server-auth.ts), and every function calls it before anything else (for example [submit-answer L14-L15](../../supabase/functions/submit-answer/index.ts#L14-L15)):

```ts
const expected = Deno.env.get("MULTIPLAYER_SERVER_SECRET");
const supplied = request.headers.get("x-quranarena-server-secret");
if (!expected || expected.length < 32 || !supplied) return 401;
const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const [a, b] = await Promise.all([digest(expected), digest(supplied)]);
let difference = 0;
for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
return difference === 0 ? null : 401;
```

Why not `supplied === expected`?

### Concept: timing attacks

`===` on strings stops at the first different character. Comparing `"Axxxx"` to the secret `"Bcdef"` returns a few nanoseconds sooner than comparing `"Bxxxx"`. With enough requests and statistics, an attacker can measure those differences and recover the secret one character at a time. This is a **timing side channel**.

The fix is a **constant-time comparison**: always look at every byte, and combine the differences with XOR and OR so the loop does the same work whether the first byte or the last one differs. Hashing both values first makes them the same length (32 bytes), so even the length of the secret doesn't leak through an early length check. Node has `crypto.timingSafeEqual` for this; Deno's standard library has its own; this code writes it out.

Note the **fail-closed** default: if the secret isn't configured (`!expected`) or is too short, every request is refused. A missing environment variable makes the feature break visibly instead of making it open to everyone. Compare with a fail-open bug like `if (expected && supplied !== expected) deny`, which allows everything when `expected` is undefined.

## Development-only and legacy paths: a checklist habit

When you audit auth code, list every way an identity can enter the system. For this repo:

1. `qf_session` cookie → `getUsableAccount`
2. guest cookie → `getGuestPlayer`
3. dev-login (dev only, two env conditions) → writes a `qf_session`
4. legacy `qalamspace_guest_player_id` → deleted, never read
5. Edge Function secret → server identity, not a player

Anything not on your list is either a bug or something you haven't found yet. Exercise 6.4.5 asks you to verify the list.

## Exercises

**6.4.1** Use the lab: sign a guest token with `{"playerId":"p1"}`, then edit the payload part by hand (decode it, change `p1` to `p2`, re-encode with base64url) and verify. What reason do you get? Now sign a token with audience `consent` and verify it as `guest`.

**6.4.2** The guest JWT lasts 7 days, the guest identity 24 hours idle. Describe a sequence of visits where the cookie is still valid but `getGuestPlayer` returns null, and say which line returns it. Then describe what the browser does next (look at who calls `POST /api/multiplayer/guest-token`).

**6.4.3** In `submit-answer/route.ts`, add (in your head, or in a scratch copy) `player_id: body.player_id ?? playerId`. Explain exactly what a cheating player could now do, and which later check, if any, would still stop them.

**6.4.4** Write a constant-time compare in `misc/course-playground/compare.mjs` using `crypto.timingSafeEqual` from `node:crypto`. What does `timingSafeEqual` do if the two buffers have different lengths? How does hashing first solve that?

**6.4.5** Prove the identity list above is complete: `grep -rn "cookies()" src/lib src/app/api` and `grep -rn "headers.get(\"cookie\")" src`. For every hit, decide which entry it belongs to.

**6.4.6** The submit-answer route returns `error.message` from the Edge Function on failure (L37-L41). What kinds of messages could reach the browser that way? Is that consistent with [`public-error.ts`](../../src/lib/public-error.ts)? (Keep your answer for lesson 6.5.)

---

Next: [6.5 The request gate: CSRF, consent, validation, errors and secrets](05-request-gate.md)
