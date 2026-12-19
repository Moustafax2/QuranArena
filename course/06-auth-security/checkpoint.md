# Module 06 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** For each cookie attribute, name the attack it blocks: `HttpOnly`, `Secure`, `SameSite=Lax`, and a server-side check of `issued_at`.

**2.** The app keeps sessions in the cookie, not in a database table. How can it still sign a user out of every device at once? Name the column, the SQL function, and the line in `session.ts` that enforces it.

**3.** In the sign-in flow, what does each of these protect against: `state`, `nonce`, `code_verifier`/`code_challenge`, the ID token's `aud` check?

**4.** Why is `redirect_to: "//evil.example"` rejected by the login route, when it starts with `/`?

**5.** The guest cookie is signed but not encrypted; the session cookie is encrypted. Justify both choices.

**6.** What happens to every user if `QF_SESSION_SECRET` is changed? List all three kinds of token affected.

**7.** Three requests arrive in parallel with the same refresh token, on one server instance. Describe what `refreshOnce` does. Why is a finished refresh shared for only 5 seconds?

**8.** QF's token endpoint answers 503 while the access token still has 2 minutes left. What does the user experience? What if it had already expired?

**9.** A route reads `player_id` from the JSON body to decide whose answer to record. What's wrong, and what's the correct pattern? Where does the "is this player in this game" check live?

**10.** Why does `requireAppServer` hash both values and XOR every byte instead of using `===`? What does it do when `MULTIPLAYER_SERVER_SECRET` isn't set, and why is that the right default?

**11.** `src/proxy.ts` lets GET requests through without an Origin check. What rule must every GET route follow for that to be safe? Name one route in the repo that bends it.

**12.** Why does the consent check need both the signed cookie *and* the `privacy_consents` row?

**13.** Why do privacy routes use `privacyIdentity` instead of `getUsableAccount`? Give two differences.

**14.** A user deletes their account. Then the operator restores a 3-day-old backup. What brings the deletion back, and what else does that function do so old sessions can't return?

**15.** (Design.) The same `QF_SESSION_SECRET` is the AES key source and the HMAC key for two JWT audiences. Propose a change that gives each purpose its own key without adding new environment variables, and describe the migration path for existing cookies.
