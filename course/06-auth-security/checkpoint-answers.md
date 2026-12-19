# Module 06 checkpoint answers

**1.** `HttpOnly`: script in the page (XSS) reading the cookie. `Secure`: network eavesdropping on plain HTTP. `SameSite=Lax`: cross-site requests carrying the cookie (most CSRF). Server-side `issued_at` check: a stolen cookie replayed past its lifetime, since the browser's `Max-Age` only binds honest browsers. (6.1, 6.3)

**2.** Each cookie records `players.session_version` at creation. `invalidate_player_sessions` (migration 009) adds 1 to it; `getUsableAccount` ([session.ts L345](../../src/lib/qf-user/session.ts#L345)) rejects and clears any cookie whose version differs. (6.1)

**3.** `state`: login CSRF, where an attacker gets your browser to complete a sign-in into their account. `nonce`: replay of an ID token from a different sign-in. PKCE: a leaked or injected authorization code being redeemed by someone without the verifier. `aud`: an ID token issued for another app being presented to Quran Arena. (6.2)

**4.** `//evil.example` is a protocol-relative URL; resolved against the app's base it becomes `https://evil.example/`, an open redirect after a real sign-in. The route requires `/` but not `//` and no backslash (browsers treat `\` like `/`). (6.2)

**5.** The guest payload (`playerId`) isn't secret; the risk is forgery, which a signature prevents. The session holds access and refresh tokens; reading them is the risk, so it must be encrypted (AES-GCM also detects tampering). (6.3)

**6.** Every encrypted cookie fails to decrypt and every JWT fails verification: all users are signed out (`qf_session`, `qf_id_token`, and any in-progress `qf_login_txn`), all guests lose their guest identity (`quranarena_guest_session`), and every consent cookie (`quranarena_privacy`) becomes invalid, so signed-in users must consent again. (6.3, 6.4, 6.6)

**7.** The first request stores its refresh promise in `sharedRefreshes` under the token; the other two find it with a matching identity and await the same promise, so QF sees one refresh and all three get the rotated tokens. After it settles the entry lives 5 more seconds, enough for requests already in flight; after that, anyone presenting the old token is sent to QF, so QF's reuse detection still catches a thief replaying an old cookie. (6.3)

**8.** 503 is transient, so the session isn't ended. With 2 minutes left, `getUsableAccount` returns the old session and the user notices nothing; the next request retries. If it had already expired, it throws `QfSessionUnavailableError`, the route answers 503 with cookies kept, and the user sees a "try again" message but stays signed in. (6.3)

**9.** Anyone could submit answers as anyone else. The player must come from the server's resolution of the cookies (`resolvePlayerId`), and the body only names the game and answer. Membership is checked inside `mp_submit_answer` in Postgres (returns `not_participant`), in the same transaction as the write. (6.4)

**10.** `===` returns as soon as a character differs, so response time leaks how much of a guess is right (a timing attack). Hashing makes both 32 bytes; XOR-OR over every byte takes the same time regardless of where they differ. With no secret, or one under 32 characters, it refuses every request: fail closed, so a configuration mistake breaks the feature instead of opening it. (6.4)

**11.** GET routes must not change state. `GET /api/auth/qf/logout` clears cookies, so a cross-site page can sign a user out (logout CSRF; low impact). (6.5)

**12.** The cookie is per-browser and can't be revoked remotely; the row can be withdrawn and is the server's record. Requiring both means withdrawing on one device stops all devices at their next request, and version changes invalidate both. (6.6)

**13.** It doesn't refresh tokens, so export and deletion work while QF is down or after consent is withdrawn; it calls `getGuestPlayer(false)` so the check doesn't extend a guest's retention. It still checks `session_version` and the 14-day lifetime. (6.6)

**14.** The operator runs `reapply_privacy_erasures` with the saved `privacy_erasure_ledger`, which re-deletes those players. It then increments every player's `session_version` and withdraws every consent receipt, so cookies and consents from before the restore don't regain access. (6.6)

**15.** Derive sub-keys from the one secret with HKDF (`crypto.subtle.deriveKey` with `info` strings such as `"quranarena session v2"`, `"quranarena guest v2"`, `"quranarena consent v2"`). Migration: write new cookies with the derived keys, and on read try the derived key first and the old key second, rewriting the cookie on success (the same pattern `readSessionCookie` uses for the old single-cookie shape). After the longest cookie lifetime (14 days for sessions, 1 year for consent, or force re-consent by bumping `CONSENT_VERSION`), remove the fallback. (6.3, 6.4)
