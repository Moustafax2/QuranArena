# Project 4: Security headers and a Content Security Policy

**Size:** M · **Layers:** `next.config.ts` or `proxy.ts`, the browser · **Prerequisites:** 4.4, 6.1, 6.5

## The problem

The app sends no security headers on its pages. [`next.config.ts`](../../next.config.ts) has no `headers()` function, and [`proxy.ts`](../../src/proxy.ts#L41) only runs for `/api/*` and only sets `Cache-Control`. So a browser loading a page gets no instruction about:

| Header | Without it |
|---|---|
| `Content-Security-Policy` | Any injected `<script>` runs. Any origin can be loaded from. |
| `Strict-Transport-Security` | A first visit over plain HTTP can be intercepted before the redirect to HTTPS. (Vercel sets HSTS on its own domains; check what it sends for `www.quranarena.ca`.) |
| `X-Content-Type-Options: nosniff` | The browser may guess a file's type and run it as script. |
| `Referrer-Policy` | Full URLs, including query strings, can leak to other sites in the `Referer` header. |
| `frame-ancestors` (CSP) or `X-Frame-Options` | Another site can put Quran Arena in an invisible iframe and trick clicks (clickjacking). |
| `Permissions-Policy` | Pages can ask for camera, microphone or location even though the app never needs them. |

The app does render HTML from outside sources with `dangerouslySetInnerHTML`: Hans Wehr entries through DOMPurify ([FlashcardReview.tsx L436](../../src/components/flashcard/FlashcardReview.tsx#L436)) and Quran Foundation translations **without** a sanitizer ([VerseDisplay.tsx L78](../../src/components/quran/VerseDisplay.tsx#L78), lesson 6.5). A CSP is the second line of defence if either ever lets a script through.

## Step 1: inventory what the browser loads

A CSP is an allowlist. Before writing one, list every origin the **browser** (not the server) talks to. Server-side fetches don't count: CSP only governs the page.

| Directive | What | Origin | Where |
|---|---|---|---|
| `img-src` | Mushaf page images | `https://files.quran.app` | [MushafView.tsx L12](../../src/components/quran/MushafView.tsx#L12), [MemorizationTester.tsx L20](../../src/app/train/memorization-tester/MemorizationTester.tsx#L20) |
| `media-src` | Verse-by-verse audio | `https://verses.quran.foundation` | [useVerseAudioPlayer.ts L6](../../src/lib/hooks/useVerseAudioPlayer.ts#L6) |
| `media-src` | Chapter audio | whatever host `audio_url` points to | [AudioPlayer.tsx L138](../../src/components/quran/AudioPlayer.tsx#L138): find out by playing a surah and watching the network tab |
| `connect-src` | Verse text for flashcards | `https://api.quran.com` | [FlashcardReview.tsx L204](../../src/components/flashcard/FlashcardReview.tsx#L204) (a browser fetch, unlike the rest of the content API) |
| `connect-src`, `script-src` | Vercel Analytics | same origin (`/_vercel/insights/*`) in production | [SiteAnalytics.tsx](../../src/components/SiteAnalytics.tsx) |
| `font-src` | Geist, Amiri | same origin: `next/font/google` downloads fonts at build time and serves them from `/_next/static` | [layout.tsx L2](../../src/app/layout.tsx#L2) |
| `connect-src` | Everything else | same origin (`/api/*`) | |

Verify the table, don't trust it: open every page in the browser with devtools, filter the network tab by domain, and play audio in both players.

## Step 2: the scripts problem

Next.js injects inline `<script>` tags into every page (the data React needs to hydrate). A strict `script-src 'self'` blocks them and the page stops working. You have three options:

1. **Nonces.** Generate a random nonce per request in `proxy.ts`, put it in the CSP header as `'nonce-<value>'`, and Next.js adds it to its own scripts. This is the strongest option, and the Next.js docs describe it. The cost: every page that uses a nonce must be rendered per request, so static pages like `/quran` (lesson 8.4) stop being static. You'd also have to widen the `proxy.ts` matcher beyond `/api/:path*`.
2. **`'unsafe-inline'` for scripts.** Easy, keeps static pages, but lets any injected inline script run, which removes most of CSP's protection against XSS.
3. **Hashes.** Not practical here, because Next.js's inline scripts change with every build and page.

Read the current Next.js CSP guide (search "Next.js Content Security Policy nonce") before you choose, because this area changes between versions. Write the trade-off you chose in the PR.

## Step 3: ship it in report-only mode first

```ts
// next.config.ts (static headers for every route)
async headers() {
  return [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy-Report-Only", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ],
  }];
},
```

`Content-Security-Policy-Report-Only` makes the browser **report** violations in the console without blocking anything. Deploy that to a preview, click through every feature, and fix every violation. Only then switch the header name to `Content-Security-Policy`.

A starting policy to refine:

```
default-src 'self';
script-src 'self' <nonce or 'unsafe-inline'>;
style-src 'self' 'unsafe-inline';
img-src 'self' data: https://files.quran.app;
media-src 'self' https://verses.quran.foundation <chapter audio host>;
connect-src 'self' https://api.quran.com;
font-src 'self';
frame-ancestors 'none';
base-uri 'self';
form-action 'self';
object-src 'none'
```

`style-src 'unsafe-inline'` is usually accepted: Tailwind and React's `style={...}` props need it, and injected styles are far less dangerous than injected scripts. Note `MushafView` uses an inline `style` for its image filter.

`form-action` and the OAuth redirect: sign-in is a `fetch` to `/api/auth/qf/login` followed by `window.location.href = payload.authorizationUrl` ([LoginPageClient.tsx L67-L95](../../src/app/login/LoginPageClient.tsx#L67-L95)). That's a navigation, not a form post, and `form-action` doesn't govern it, so `form-action 'self'` is enough. CSP has no directive that restricts top-level navigation.

## Step 4: test it

- Add a check to [`verify-release.cjs`](../../scripts/verify-release.cjs) that `/` and `/quran` send each header with the expected value.
- Write a test that builds the header list from `next.config.ts` and asserts the CSP contains `frame-ancestors 'none'` and no `*` source.
- Manual: in devtools, run `document.body.insertAdjacentHTML("beforeend", "<img src=x onerror=alert(1)>")` on a page. With a real CSP (no `'unsafe-inline'` for scripts), the handler must not run.

## Acceptance criteria

- [ ] Every page sends the headers above.
- [ ] No CSP violations in the console while using every feature: reader, both audio players, Mushaf view, flashcards (including Hans Wehr and verse lookup), memorization tester, multiplayer, sign-in and sign-out.
- [ ] The decision on nonces vs `'unsafe-inline'` is written down with its cost.
- [ ] `verify-release.cjs` checks the headers.

## Reviewer questions

1. Why doesn't CSP care about the server's fetch to the Quran Foundation content API?
2. What does `frame-ancestors 'none'` protect against, and why is it better than `X-Frame-Options`?
3. If you pick `'unsafe-inline'` for scripts, what protection does the CSP still give you?
4. `FlashcardReview` fetches `api.quran.com` from the browser while everything else goes through the server. Should it go through the server too? Consider privacy (lesson 6.6): what does the browser reveal to `api.quran.com` by calling it directly?
5. Should the sanitizer gap in `VerseDisplay.tsx` be fixed even with a CSP in place? Why is defence in depth worth the extra code?
