# 6.6 Privacy: consent, export, deletion and retention

Security keeps attackers out. Privacy is about what the app itself does with people's data: what it collects, with what permission, for how long, and how people can see it or make it go away. Quran Arena stores **religious practice data** (which verses someone memorizes, their mistakes, their study history). Laws like the GDPR in the EU and Quebec's Law 25 treat religious belief as a special category that needs **explicit** consent. That's why this codebase has more privacy machinery than a typical hobby project.

This lesson is about how the code works, not legal advice.

## The map

```mermaid
flowchart LR
    subgraph Browser
        CC["quranarena_privacy<br/>signed consent token"]
        LS["localStorage<br/>guest study data"]
    end
    subgraph Server["Next.js"]
        PC["/api/privacy/consent<br/>GET status, POST give, DELETE withdraw"]
        PE["/api/privacy/export"]
        PD["/api/privacy/delete"]
        PX["/api/privacy/disconnect"]
    end
    subgraph DB["Postgres"]
        RC[("privacy_consents<br/>receipts")]
        F["export_player_data()<br/>delete_player_data()<br/>withdraw_player_consent()<br/>invalidate_player_sessions()"]
        CL["cleanup_privacy_data()<br/>pg_cron every 15 min"]
        L[("privacy_erasure_ledger")]
    end
    CC --> PC --> RC
    PE --> F
    PD --> F --> L
    PX --> F
    CL --> F
```

The user-facing page is [`src/app/privacy/controls/page.tsx`](../../src/app/privacy/controls/page.tsx). Read its paragraphs (L58-L62): they promise specific behavior, and this lesson checks the code delivers it.

## Consent

### Two halves: a cookie and a receipt

Consent is stored twice, for different reasons:

- A **signed cookie** (`quranarena_privacy`) holding `{ receiptId, eligible, religiousData, version }`. The proxy can check it on every request cheaply.
- A **receipt row** in `privacy_consents` (`id`, `version`, `player_id`, `accepted_at`, `withdrawn_at`). It's the server's record that consent was given and when, and it can be withdrawn server-side.

The cookie alone isn't enough: if a user withdraws consent on their phone, their laptop's cookie still looks valid. So [`getConsentReceipt`](../../src/lib/privacy/consent.ts#L6-L15) checks both: the token must verify and carry the current version, **and** its receipt row must exist, match the version, and have `withdrawn_at is null`.

### Giving consent

[`POST /api/privacy/consent`](../../src/app/api/privacy/consent/route.ts#L21-L50):

1. **L22-L29**: if the visitor says they're under 13, or the existing token already says so, store `eligible: false` for a year and answer 403. The under-13 answer is sticky on purpose.
2. **L30-L32**: otherwise require all four values exactly: `eligible: true`, `religiousData: true`, `noticeRead: true`, and the **current** `CONSENT_VERSION`. Explicit consent means the user ticked an unticked box (`consent-client.ts` [L22-L25](../../src/lib/privacy/consent-client.ts#L22-L25) describes the UI contract).
3. **L34-L46**: generate a receipt id, insert the row (linked to the player if one is already identified), and set the signed cookie with that id.

### Versioning

[`CONSENT_VERSION = "2026-10-24"`](../../src/lib/privacy/tokens.ts#L3). When the privacy notice changes materially, bumping this string invalidates every existing consent at once: `hasPrivacyConsent` (L32-L35) and `getConsentReceipt` both compare versions, so every signed-in user is asked again. No migration needed.

### Linking consent to an account

A visitor consents **before** signing in, so the receipt is created with `player_id = null`. At the callback, `attachConsent` ([consent.ts L17-L23](../../src/lib/privacy/consent.ts#L17-L23)) sets `player_id` on the receipt. If there's no valid receipt, it throws and the sign-in fails. Consent first, account second, never the other way round.

### Withdrawing

`DELETE /api/privacy/consent` (L52-L71) calls `withdraw_player_consent` (stamps `withdrawn_at` on **all** the player's receipts, [migration 010 L60-L66](../../supabase/migrations/010_privacy_lifecycle.sql#L60-L66)), withdraws this browser's receipt, and deletes the cookie. The page then clears local storage.

Other open tabs and devices find out at their next check: the proxy's consent gate starts answering 403 `CONSENT_REQUIRED`, and the client's `PrivacyGate` ([`src/components/legal/PrivacyGate.tsx` L18-L52](../../src/components/legal/PrivacyGate.tsx#L18-L52)) re-checks every 30 seconds, on focus, and when another tab clears storage. You studied that effect's listeners in Module 03; now you know what it's for.

Withdrawing consent **doesn't delete data**. The controls page says so explicitly. Deletion is a separate, deliberate action.

## Identity for privacy actions

Privacy routes use their own identity function, [`privacyIdentity`](../../src/lib/privacy/account.ts#L8-L20), not `getUsableAccount`:

```ts
// Prove ownership without requiring QF to be online or refreshing tokens
// after consent has been withdrawn. readSessionCookie enforces the app TTL.
const session = await readSessionCookie();
if (session) {
  const { data } = await admin.from("players").select("id, session_version").eq("id", session.player_id).maybeSingle();
  if (data?.session_version === session.session_version) return { playerId: session.player_id, session };
}
const guest = await getGuestPlayer(false);
```

The differences are deliberate:

- **No token refresh.** If QF is down, you can still export or delete your data. A privacy right shouldn't depend on a third party being online.
- **Still checks `session_version`** and the 14-day lifetime. A stale or invalidated cookie can't delete anyone's data.
- **`getGuestPlayer(false)`**: `touch = false`, so checking a guest's identity for a privacy action doesn't extend their 24-hour retention.

## Export (right of access)

[`GET /api/privacy/export`](../../src/app/api/privacy/export/route.ts) calls `export_player_data` ([migration 009 L31-L50](../../supabase/migrations/009_privacy_controls.sql#L31-L50)), one SQL statement that builds a JSON document of every table holding the player's data. Two details:

- `to_jsonb(p) - 'session_version'` removes an internal security field from the export. The `-` operator on `jsonb` deletes a key.
- `Content-Disposition: attachment` makes the browser download it as `quranarena-data.json`, and `Cache-Control: no-store` keeps it out of caches.

The controls page adds the browser's own localStorage study data to the download (page.tsx L39-L48), because guest data that never reached the server is still the user's data.

## Deletion (right to erasure)

[`POST /api/privacy/delete`](../../src/app/api/privacy/delete/route.ts):

1. **L9**: require `confirmation: "DELETE"`. A typed confirmation stops an irreversible action from happening by accident. It is **not** a CSRF defense: the value is fixed and public, so a forged request could include it. The proxy's Origin check is what stops CSRF here.
2. **L11-L12**: identify the caller with `privacyIdentity`.
3. **L15-L18**: try to revoke the QF tokens ([`revokeQfSession`](../../src/lib/privacy/account.ts#L22-L36), RFC 7009 token revocation). If QF is down, **carry on**: the app's own data is deleted regardless, and the response reports `qfDisconnected: false`. The comment says it: partial success must never be presented as complete.
4. **L19**: `purgePlayerData` → `delete_player_data`.
5. **L22-L25**: clear every app cookie.

### The deletion function

`delete_player_data` is two layers. The core, from [migration 009 L52-L80](../../supabase/migrations/009_privacy_controls.sql#L52-L80), does the work in **one transaction**, so it's all or nothing:

- Lock the player row (`for update`) so nothing else changes it mid-deletion.
- For each room the player hosts: hand it to the earliest-joined other member, or delete it (and its games) if nobody's left. Deleting your account shouldn't destroy a room your friends are playing in.
- Set `games.winner_id = null` where they won. Other players' game history stays; it just no longer points to a deleted person.
- Delete answers, memberships, friendships, mistakes and invitations.
- Delete the `players` row; foreign keys with `on delete cascade` remove flashcards, reviews, preferences, memorization attempts and consent receipts.

Migration 010 renamed that to `delete_player_data_core` and wrapped it ([L30-L40](../../supabase/migrations/010_privacy_lifecycle.sql#L30-L40)): the wrapper also inserts the player's id into `privacy_erasure_ledger`.

### Why a ledger, and the backup problem

Databases are backed up. If the operator restores last week's backup, every account deleted this week comes back to life, which breaks the promise to those users. The ledger is a list of erased player ids (no names, no emails, nothing else). After a restore, the operator runs [`reapply_privacy_erasures`](../../supabase/migrations/010_privacy_lifecycle.sql#L103-L122) with the saved ledger, which deletes them again, then bumps **every** `session_version` and withdraws **every** consent receipt, so no session or consent from before the restore can come back either.

### Deletion from Quran Foundation's side

If someone deletes their Quran.com account, QF may notify connected apps. [`purge_qf_user_data`](../../supabase/migrations/010_privacy_lifecycle.sql#L45-L58) is ready for that: it records the event id in `privacy_deletion_events` **in the same transaction** as the deletion, so a redelivered event is a no-op (`on conflict do nothing; if not found then return`). That's an **idempotent** handler: processing a message twice has the same effect as once. The TypeScript side ([`deletion.ts` L9-L22](../../src/lib/privacy/deletion.ts#L9-L22)) has a comment worth reading closely: no public webhook calls it yet, because whoever adds one must first verify the provider's signature. A webhook that accepts any subject id would be a "delete anyone's account" endpoint.

## Disconnect

[`POST /api/privacy/disconnect`](../../src/app/api/privacy/disconnect/route.ts) revokes the QF tokens and calls `invalidate_player_sessions` (the `session_version + 1` from lesson 6.1). All devices are signed out; data stays. Unlike delete, it **fails** if QF can't confirm revocation (L10 throws), because the whole point of the action is the revocation.

| Action | QF tokens | Sessions on other devices | Server data | This browser's data |
|---|---|---|---|---|
| Sign out | kept at QF | still valid | kept | scheduler copy cleared |
| Disconnect | revoked (required) | ended (`session_version`) | kept | cleared by the page |
| Withdraw consent | untouched | blocked by consent gate | kept | cleared |
| Delete | revoked (best effort) | gone (row deleted) | deleted | cleared |

## Retention: deleting what nobody asked to keep

Data minimization means not keeping data longer than needed. Two clocks run:

**On the server**, [`cleanup_privacy_data`](../../supabase/migrations/010_privacy_lifecycle.sql#L79-L94) runs every 15 minutes via pg_cron ([`supabase/operations/schedule-privacy-cleanup.sql`](../../supabase/operations/schedule-privacy-cleanup.sql)):

- guests idle for 24 hours → `delete_player_data` (with `for update skip locked`, so a guest being touched right now is skipped, not waited on);
- unlinked consent receipts older than a year (the cookie's maximum age);
- withdrawn receipts after 30 days;
- ledger and deletion-event entries after 90 days.

**In the browser**, guests' study data lives in localStorage, which no server can delete while the browser is closed. So [`browser-storage.ts`](../../src/lib/privacy/browser-storage.ts) enforces the same 24-hour rule locally: `touchGuestStorage` (L11-L15) records activity, and if the last activity is a day old, `clearLearningStorage` (L4-L10) removes every key matching the app's prefixes. `PrivacyGate` calls it before study features mount.

## Analytics

The app uses page-view analytics, and the component that sends them, `SiteAnalytics`, redacts URLs first. The principle is the same as everywhere in this lesson: even third-party analytics shouldn't receive room ids, player ids or verse keys in page paths. Find the component (`grep -rn SiteAnalytics src`) and check what it strips.

## Exercises

**6.6.1** Walk through the controls page's promises (L58-L62) one sentence at a time and point to the code that keeps each. Mark any sentence the code doesn't fully support.

**6.6.2** In the practice database (`node course/05-supabase/tools/db.mjs`): insert a player who hosts a room with one other member and has a flashcard and a consent receipt. Run `select delete_player_data('<id>');` as `service_role`. Check: who hosts the room now, is the flashcard gone, what's in `privacy_erasure_ledger`?

**6.6.3** Then run `select export_player_data('<other player id>');` and read the JSON. Which tables are missing from the export that hold data about this player? (Compare with the ER diagram in lesson 5.2.)

**6.6.4** Explain why `privacyIdentity` doesn't call `getUsableAccount`. Give one scenario where using `getUsableAccount` would stop a user from deleting their data.

**6.6.5** `cleanup_privacy_data` deletes ledger entries after 90 days. What does that imply about how old a backup can be and still be safely restored with `reapply_privacy_erasures`? Who has to remember that, and where is it written down? (Look in `supabase/operations/`.)

**6.6.6** Design the QF deletion webhook route that would call `purgeVerifiedQfAccount`. List what you'd verify before calling it, in order. What should it answer for a duplicate delivery, and why does the SQL already make that safe?

**6.6.7** Change `CONSENT_VERSION` in a scratch branch and sign in again in dev. Describe everything that happens, from the first API call after the change.

---

Next: [Checkpoint](checkpoint.md)
