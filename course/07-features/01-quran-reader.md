# 7.1 Reading the Quran: content API, audio and bookmarks

The reader is the part of the app most people see first: the surah list, a surah's verses with translation, the Mushaf page view, recitation audio, and bookmarks synced with Quran.com. Module 04 used its pages to teach server components and caching. This lesson is about where the text and audio come from, how the server talks to Quran Foundation's APIs, and how bookmarks reach a user's Quran.com account.

## Two kinds of Quran Foundation access

Quran Arena calls QF APIs in two completely different ways, and mixing them up is the most common confusion in this part of the code.

| | Content API | User API |
|---|---|---|
| What | Quran text, translations, chapters, audio | a specific user's bookmarks, profile, follows |
| Whose permission | the **app's** (no user involved) | the **user's** (from sign-in, lesson 6.2) |
| OAuth flow | **client credentials** | authorization code + PKCE |
| Token lives in | server memory, shared by all requests | the user's encrypted session cookie |
| Code | [`src/lib/quran/`](../../src/lib/quran/), [`src/lib/api/`](../../src/lib/api/) | [`src/lib/qf-user/user-api.ts`](../../src/lib/qf-user/user-api.ts) |
| Base URL | `{apiBase}/content/api/v4/...` | `{apiBase}/auth/v1/...` |

## The content API client

### Client credentials and the token cache

[`src/lib/quran/auth.ts`](../../src/lib/quran/auth.ts) gets an app-level token: `POST /oauth2/token` with `grant_type=client_credentials` and the app's id and secret in a Basic auth header (L63-L81). There's no user and no browser redirect; the server simply proves it is Quran Arena.

Tokens last a while, so they're cached per scope in a module-level `Map` (L37), stored with an expiry one minute early (`TOKEN_EXPIRY_BUFFER_MS`, L35 and L104) so a token never expires mid-request. And [`getQuranFoundationAccessToken` L135-L150](../../src/lib/quran/auth.ts#L135-L150) uses the **shared in-flight promise** pattern from lesson 1.5:

```ts
let inFlightTokenRequest = inFlightTokenRequests.get(scope);
if (!inFlightTokenRequest) {
  inFlightTokenRequest = requestAccessToken(scope).finally(() => {
    inFlightTokenRequests.delete(scope);
  });
  inFlightTokenRequests.set(scope, inFlightTokenRequest);
}
return inFlightTokenRequest;
```

A cold server rendering a page that makes 10 content requests at once sends **one** token request, not ten. Compare with `refreshOnce` in lesson 6.3: same idea, but much simpler because a client-credentials token isn't rotated and isn't tied to a person, so sharing it can't leak anything.

### Fetching with the token

[`src/lib/quran/client.ts`](../../src/lib/quran/client.ts):

- **L49-L55**: content paths are prefixed with `/content/api/v4`.
- **L83-L103**: every request carries `x-auth-token` and `x-client-id` (QF's header names, not the standard `Authorization: Bearer`). And unless the caller asked for a specific `cache` mode, it sets `next: { revalidate }`, default one hour, capped at a day (L99). That's Next.js's data cache from lesson 4.3: the same Quran text is fetched from QF at most once an hour per URL, not on every page view.
- **L120-L123**: on a 401, clear the token cache and retry **once** (`retryOnUnauthorized` becomes `false`). A token revoked early is fixed transparently; a misconfigured client ID doesn't loop forever.
- **L125-L133**: other failures become a `QuranApiError` carrying `status`, `path` and the response body as `details`.

### Thin wrappers and fallbacks

[`src/lib/api/`](../../src/lib/api/) is the layer pages call: `getChapters`, `getChapter`, `getVersesByChapter`, `getVersesByPage`, and so on. Two things to notice.

**Pagination in parallel.** QF returns at most 50 verses per page; Al-Baqarah has 286. [`getVersesByChapter` L73-L111](../../src/lib/api/verses.ts#L73-L111) fetches page 1, reads `total_pages`, then fetches every other page **at once** with `Promise.all` and flattens them:

```ts
const remainingPages = await Promise.all(
  Array.from({ length: total_pages - 1 }, (_, i) => apiGet(..., { page: i + 2, ... }))
);
return { verses: [firstPage, ...remainingPages].flatMap((r) => r.verses), ... };
```

`Array.from({ length: n }, fn)` builds `[fn(_, 0), fn(_, 1), ...]`, here the page numbers 2 to `total_pages`. Six sequential requests at 150 ms each would take 900 ms; in parallel, about 150 ms. The cost: if any page fails, `Promise.all` rejects and the whole surah fails, which is the right behavior for text that must be complete.

**Fallback to the public API.** `getChapter` ([chapters.ts L42-L61](../../src/lib/api/chapters.ts#L42-L61)) and `getVersesByChapter` catch a 404 from the QF content API and retry against the public `api.quran.com/api/v4` (no auth), and for a chapter finally search the full chapter list. The comment says the individual chapter endpoint was unreliable. `isQuranApiNotFound` (L8-L24) checks the error three ways (`instanceof`, then the `name` and `status` fields, then the message text) because of the cross-module `instanceof` problem from lesson 1.5. It's also **duplicated** verbatim in `verses.ts`; a good refactoring exercise.

```mermaid
flowchart TD
    A["getVersesByChapter(2)"] --> B["apiGet page 1<br/>QF content API"]
    B -->|ok| C["read total_pages = 6"]
    C --> D["Promise.all pages 2..6"]
    D --> E["flatMap verses"]
    B -->|404| F["public api.quran.com<br/>same pagination"]
    B -->|other error| G["throw → error.tsx"]
```

## Audio

Recitation audio is two route handlers that proxy QF's audio metadata:

- [`/api/quran/verse-recitation/[reciterId]/[chapterNumber]`](../../src/app/api/quran/verse-recitation/[reciterId]/[chapterNumber]/route.ts): per-verse audio files with timestamps
- `/api/quran/chapter-recitation/[reciterId]/[chapterNumber]`: one file for the whole chapter

Why proxy at all, instead of the browser calling QF? Because the content API needs the client-credentials token, which must never reach the browser. The route validates both params with `Number.isInteger` (L14-L22) before using them.

The browser side is the verse player you studied in Module 03 (`VersePlayerContext`, `useVerseAudioPlayer`, [`src/components/quran/verse-player/`](../../src/components/quran/verse-player/)). It fetches the file list once, then plays an `<audio>` element, moving the highlight as `timeupdate` events pass each verse's timestamp.

One thing to check yourself (exercise 7.1.4): on a `QuranApiError`, this route returns `error.details`, the upstream response body, to the browser (L28-L32).

## Bookmarks: the user API

A signed-in user who ticked "bookmark sync" at sign-in (scope `bookmark`, lesson 6.2) gets their Quran.com bookmarks in Quran Arena, and bookmarks made here appear on Quran.com.

```mermaid
sequenceDiagram
    participant UI as useBookmarks hook
    participant R as /api/auth/qf/bookmarks
    participant S as getUsableSession
    participant QF as QF user API
    UI->>R: POST { chapterId, verseNumber }
    R->>S: session from cookie (refresh if needed)
    R->>QF: POST /auth/v1/bookmarks<br/>x-auth-token: user's access token
    QF-->>R: bookmark
    R-->>UI: JSON + cookie headers
```

[`user-api.ts` `request()` L42-L82](../../src/lib/qf-user/user-api.ts#L42-L82) checks scopes **before** calling QF:

```ts
const touchesBookmarks = path.startsWith("/bookmarks") || /^\/collections\/[^/]+\/bookmarks/.test(path);
if (touchesBookmarks && !grantedScopes.includes("bookmark")) {
  throw new QfUserApiError("Connect bookmark permission from the sign-in page first.", 403);
}
```

QF would refuse anyway, but checking locally gives a clear message and saves a round trip. Deleting is subtle ([L161-L189](../../src/lib/qf-user/user-api.ts#L161-L189)): a bookmark that's in the user's Favorites collection must be removed through the collections endpoint, which needs the extra `collection` scope that QF has to approve for the app (the `QF_REQUEST_COLLECTION_SCOPE` flag from lesson 6.2).

Fetching the list pages through QF's cursor pagination with a hard limit, and throws "Exceeded ... pagination limit" rather than looping forever if QF keeps returning a next cursor (L98-L140). **Every loop over an external API needs an upper bound.**

The route, [`src/app/api/auth/qf/bookmarks/route.ts`](../../src/app/api/auth/qf/bookmarks/route.ts), is older than the flashcard routes and shows it. Compare it with the patterns from Module 06 (exercise 7.1.3).

## Exercises

**7.1.1** Draw the full path of the Quran text for `/quran/surah/2`, from the page component to QF and back, naming every function and the cache layer at each hop. How many HTTP requests does a cold server make to QF? A warm one within the hour?

**7.1.2** `getChapter` has three ways to get a chapter. Write down when each is used. Then remove the duplication: move `isQuranApiNotFound` into `src/lib/api/client.ts` (in a scratch branch) and run `npx tsc --noEmit`.

**7.1.3** Review the bookmarks route against Module 06. Find at least three differences from the flashcard routes: what happens to rotated cookies on the 401 path? What happens if `getUsableSession` throws `QfSessionUnavailableError`? What reaches the browser on a QF error? Rewrite `GET` the way a flashcard route would do it.

**7.1.4** Should the audio route return `details` to the browser? Make the argument both ways, then decide using `public-error.ts`'s rule.

**7.1.5** The content client retries once on 401 by clearing **all** cached tokens (`clearQuranFoundationAccessTokenCache`). Under what circumstances is clearing all scopes, rather than just the failing one, a problem? Is it here?

**7.1.6** QF's content API might start returning 100 verses per page. Which code adapts automatically and which hard-codes 50? (Search for `per_page`.)

---

Next: [7.2 Question generation](02-question-generation.md)
