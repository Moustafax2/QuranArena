# Repo map

Every source file in the repo, grouped by folder, with what it does and the lesson that covers it. Use it two ways: as a lookup while you work, and as a self-test. Cover the "What it does" column and explain each file from memory. If you can do that for every row, you know the repo front to back.

Lesson numbers link to the course: **1.x** JavaScript, **2.x** TypeScript, **3.x** React, **4.x** Next.js, **5.x** Supabase, **6.x** auth and security, **7.x** features, **8.x** testing and deployment, **P1–P6** capstone projects. Files marked 💀 have no importer (capstone [P2](../09-capstone/02-dates-and-hygiene.md#2d-remove-dead-code)).

## The top level

| Path | What it does | Lesson |
|---|---|---|
| [package.json](../../package.json) | Dependencies and the npm scripts (`dev`, `build`, `test`, `lint`, `verify:release`, `build-lexical-db`) | [2.4](../02-typescript/04-toolchain.md), [8.1](../08-testing-deployment/01-how-tests-work.md) |
| [tsconfig.json](../../tsconfig.json) | Strict TS, the `@/` path alias, excludes `supabase/functions` and `misc` | [2.4](../02-typescript/04-toolchain.md) |
| [next.config.ts](../../next.config.ts) | `outputFileTracingIncludes` for the two server-only data files | [4.5](../04-nextjs/05-proxy-config-build.md), [8.4](../08-testing-deployment/04-build-deploy.md) |
| [eslint.config.mjs](../../eslint.config.mjs) | Next.js + TS lint rules; allows `require` in `.cjs` | [8.4](../08-testing-deployment/04-build-deploy.md) |
| [postcss.config.mjs](../../postcss.config.mjs) | Tailwind v4 through PostCSS | [3.5](../03-react/05-rendering-performance-styling.md) |
| [.env.example](../../.env.example) | Every environment variable, documented | [8.4](../08-testing-deployment/04-build-deploy.md) |
| [data/](../../data) | `hanswehr.sqlite`, `al-muyassar-fi-al-gharib.json`: dictionaries read only by the server | [7.5](../07-features/05-memorization-progress-social.md) |
| [public/](../../public) | Static files: logo, icons, `manifest.json`, `sw.js` (retires an old offline cache), `data/lexical-db.json` and the corpus file | [7.4](../07-features/04-flashcards.md), [8.3](../08-testing-deployment/03-scripts.md) |
| [docs/](../../docs) | Audit triage, privacy operations runbook, flashcard plans and verification reports, legal checklist | [8.4](../08-testing-deployment/04-build-deploy.md) |

## `src/app`: pages (App Router)

| Path | What it does | Lesson |
|---|---|---|
| [layout.tsx](../../src/app/layout.tsx) | Root layout: fonts, header, footer, providers, privacy gate, analytics | [4.1](../04-nextjs/01-routing.md) |
| [providers.tsx](../../src/app/providers.tsx) | Client providers (auth state, verse player) | [3.4](../03-react/04-context-and-custom-hooks.md) |
| [page.tsx](../../src/app/page.tsx), [loading.tsx](../../src/app/loading.tsx), [error.tsx](../../src/app/error.tsx), [not-found.tsx](../../src/app/not-found.tsx) | Home page and the special files for loading, errors and 404 | [4.1](../04-nextjs/01-routing.md) |
| [quran/page.tsx](../../src/app/quran/page.tsx) | Surah list; prerendered at build, so the build needs QF credentials | [4.3](../04-nextjs/03-data-fetching-and-caching.md), [8.4](../08-testing-deployment/04-build-deploy.md) |
| [quran/surah/[id]](../../src/app/quran/surah/[id]/page.tsx), [quran/page-view/[pageNumber]](../../src/app/quran/page-view/[pageNumber]/page.tsx) | A surah's verses; a Mushaf page | [7.1](../07-features/01-quran-reader.md) |
| [quran/search](../../src/app/quran/search/page.tsx), [quran/bookmarks](../../src/app/quran/bookmarks/page.tsx), [quran/settings](../../src/app/quran/settings/page.tsx) | Search, synced bookmarks, integration status | [7.1](../07-features/01-quran-reader.md) |
| [play/page.tsx](../../src/app/play/page.tsx) | Create or join a multiplayer room | [7.3](../07-features/03-multiplayer.md) |
| [play/[roomId]/page.tsx](../../src/app/play/[roomId]/page.tsx) | The whole multiplayer game screen: lobby, rounds, results, review (1,555 lines) | [7.3](../07-features/03-multiplayer.md), [P1](../09-capstone/01-answer-leak.md), [P6](../09-capstone/06-feature-play-again.md) |
| [train/page.tsx](../../src/app/train/page.tsx) | Training hub | [7.4](../07-features/04-flashcards.md) |
| [train/flashcards/*](../../src/app/train/flashcards) | Flashcards hub, intake, select, review, browse, stats, settings | [7.4](../07-features/04-flashcards.md) |
| [train/memorization-tester](../../src/app/train/memorization-tester/MemorizationTester.tsx) | Recite-and-rate memorization tester | [7.5](../07-features/05-memorization-progress-social.md) |
| [progress/ProgressPageClient.tsx](../../src/app/progress/ProgressPageClient.tsx) | Progress dashboard; builds the read model in the browser | [7.5](../07-features/05-memorization-progress-social.md), [8.2](../08-testing-deployment/02-writing-a-test.md) |
| [friends/page.tsx](../../src/app/friends/page.tsx) | Friends, requests, search | [7.5](../07-features/05-memorization-progress-social.md) |
| [login](../../src/app/login/LoginPageClient.tsx), [auth/callback](../../src/app/auth/callback/page.tsx), [account](../../src/app/account/page.tsx), [dev/auth](../../src/app/dev/auth/DevAuthClient.tsx) | Sign-in with consent, callback landing, account page, local fake login | [6.2](../06-auth-security/02-oauth-oidc-pkce.md) |
| [privacy](../../src/app/privacy/page.tsx), [privacy/controls](../../src/app/privacy/controls/page.tsx), [terms](../../src/app/terms/page.tsx), [credits](../../src/app/credits/page.tsx) | Legal pages and privacy controls (export, delete, withdraw) | [6.6](../06-auth-security/06-privacy.md) |

## `src/app/api`: route handlers

| Route | What it does | Lesson |
|---|---|---|
| `auth/qf/login`, `auth/callback`, `auth/qf/logout`, `auth/qf/session` | OAuth start with PKCE, code exchange, sign-out, session read and refresh | [6.2](../06-auth-security/02-oauth-oidc-pkce.md), [6.3](../06-auth-security/03-session-cookie-and-refresh.md) |
| `auth/qf/dev-login` | Fake login outside production | [6.2](../06-auth-security/02-oauth-oidc-pkce.md) |
| `auth/qf/bookmarks` | Bookmarks through the QF user API | [7.1](../07-features/01-quran-reader.md) |
| `quran/chapter-recitation/...`, `quran/verse-recitation/...` | Audio metadata proxied from the content API | [7.1](../07-features/01-quran-reader.md) |
| `multiplayer/create-room`, `join-room`, `start-game`, `submit-answer`, `leave-room`, `heartbeat-room` | Each calls its Edge Function with the server secret | [7.3](../07-features/03-multiplayer.md) |
| `multiplayer/state` | The polled read endpoint: room, roster, game, rounds, answers | [7.3](../07-features/03-multiplayer.md), [P1](../09-capstone/01-answer-leak.md) |
| `multiplayer/guest-token` | Creates a guest player and signs the guest cookie | [6.4](../06-auth-security/04-guests-and-trust.md), [P3](../09-capstone/03-api-hardening.md#3c-rate-limiting) |
| `game/question` 💀 | Old single-question endpoint | [7.2](../07-features/02-question-generation.md) |
| `flashcards/cards`, `cards/[id]`, `cards/word/[wordId]`, `reviews`, `reviews/[id]`, `preferences`, `reset` | Flashcard storage for signed-in users | [7.4](../07-features/04-flashcards.md) |
| `memorization/attempts`, `memorization/question` | Memorization history and prompts | [7.5](../07-features/05-memorization-progress-social.md) |
| `progress` | Server half of the progress dashboard | [7.5](../07-features/05-memorization-progress-social.md) |
| `social/friends`, `friends/[userId]`, `users/search`, `invitations`, `invitations/[id]`, `.../accept`, `.../decline` | Friends and game invitations | [7.5](../07-features/05-memorization-progress-social.md) |
| `hanswehr`, `muyassar` | Dictionary lookups from `data/` | [7.5](../07-features/05-memorization-progress-social.md) |
| `privacy/consent`, `export`, `delete`, `disconnect` | Consent receipts and privacy rights | [6.6](../06-auth-security/06-privacy.md) |

## `src/proxy.ts`

| Path | What it does | Lesson |
|---|---|---|
| [proxy.ts](../../src/proxy.ts) | Runs before every `/api/*` request: same-origin check for writes, consent and age gate, `no-store` | [4.5](../04-nextjs/05-proxy-config-build.md), [6.5](../06-auth-security/05-request-gate.md) |

## `src/lib`

### Quran content and the reader

| Path | What it does | Lesson |
|---|---|---|
| [quran/config.ts](../../src/lib/quran/config.ts) | Reads and checks QF env; throws `QuranConfigurationError` | [7.1](../07-features/01-quran-reader.md), [8.4](../08-testing-deployment/04-build-deploy.md) |
| [quran/auth.ts](../../src/lib/quran/auth.ts) | Client-credentials token with a shared in-flight promise | [7.1](../07-features/01-quran-reader.md) |
| [quran/client.ts](../../src/lib/quran/client.ts) | Content API GET with 401 retry and public-API fallback | [7.1](../07-features/01-quran-reader.md) |
| [quran/status.ts](../../src/lib/quran/status.ts), [quran/reciters.ts](../../src/lib/quran/reciters.ts), [quran/translation-text.ts](../../src/lib/quran/translation-text.ts) | Integration health check; reciter list; footnote stripping | [7.1](../07-features/01-quran-reader.md) |
| [api/](../../src/lib/api) (`client`, `chapters`, `verses`, `audio`, `verse-audio`, `search`, `index`) | Typed wrappers over the content API; `server-only` | [7.1](../07-features/01-quran-reader.md) |
| [data/chapters-data.ts](../../src/lib/data/chapters-data.ts) | Static surah metadata | [7.1](../07-features/01-quran-reader.md) |
| [hooks/useAudioPlayer.ts](../../src/lib/hooks/useAudioPlayer.ts), [hooks/useVerseAudioPlayer.ts](../../src/lib/hooks/useVerseAudioPlayer.ts) | Chapter audio; verse-by-verse audio with highlighting | [3.3](../03-react/03-effects-and-refs.md), [7.1](../07-features/01-quran-reader.md) |
| [hooks/useVerseAudioFiles.ts](../../src/lib/hooks/useVerseAudioFiles.ts) 💀 | Older audio-files hook | |
| [hooks/useBookmarks.ts](../../src/lib/hooks/useBookmarks.ts) | Bookmark state and sync | [7.1](../07-features/01-quran-reader.md) |

### Auth, sessions and privacy

| Path | What it does | Lesson |
|---|---|---|
| [qf-user/config.ts](../../src/lib/qf-user/config.ts) | OAuth endpoints, scopes, redirect URIs | [6.2](../06-auth-security/02-oauth-oidc-pkce.md) |
| [qf-user/pkce.ts](../../src/lib/qf-user/pkce.ts), [qf-user/oidc.ts](../../src/lib/qf-user/oidc.ts) | PKCE verifier and challenge; ID token verification | [6.2](../06-auth-security/02-oauth-oidc-pkce.md) |
| [qf-user/session.ts](../../src/lib/qf-user/session.ts) | The AES-GCM `qf_session` cookie, refresh, `session_version` | [6.3](../06-auth-security/03-session-cookie-and-refresh.md) |
| [qf-user/user-api.ts](../../src/lib/qf-user/user-api.ts), [qf-user/user-profile.ts](../../src/lib/qf-user/user-profile.ts), [qf-user/types.ts](../../src/lib/qf-user/types.ts), [qf-user/dev-auth.ts](../../src/lib/qf-user/dev-auth.ts) | QF user API calls; player rows for QF users; types; dev-login switch | [6.3](../06-auth-security/03-session-cookie-and-refresh.md), [7.1](../07-features/01-quran-reader.md) |
| [hooks/useAuth.ts](../../src/lib/hooks/useAuth.ts), [auth-refresh.ts](../../src/lib/auth-refresh.ts), [current-player.ts](../../src/lib/current-player.ts) | Client auth state; single-flight refresh; the tab's player id in memory | [3.4](../03-react/04-context-and-custom-hooks.md), [6.3](../06-auth-security/03-session-cookie-and-refresh.md) |
| [privacy/tokens.ts](../../src/lib/privacy/tokens.ts) | HS256 guest and consent tokens, `sameOrigin` | [6.4](../06-auth-security/04-guests-and-trust.md), [6.5](../06-auth-security/05-request-gate.md) |
| [privacy/consent.ts](../../src/lib/privacy/consent.ts), [consent-client.ts](../../src/lib/privacy/consent-client.ts), [account.ts](../../src/lib/privacy/account.ts), [deletion.ts](../../src/lib/privacy/deletion.ts), [browser-storage.ts](../../src/lib/privacy/browser-storage.ts) | Consent receipts; identity for privacy actions; purge; local storage expiry | [6.6](../06-auth-security/06-privacy.md) |
| [public-error.ts](../../src/lib/public-error.ts) | `PublicError` and safe client messages | [6.5](../06-auth-security/05-request-gate.md), [P3](../09-capstone/03-api-hardening.md) |
| [api-validation.ts](../../src/lib/api-validation.ts) | Small request-body guards | [6.5](../06-auth-security/05-request-gate.md), [P3](../09-capstone/03-api-hardening.md) |
| [settle.ts](../../src/lib/settle.ts) | Runs work and returns how it ended, never rejecting | [1.3](../01-javascript/03-async.md) |

### Database access

| Path | What it does | Lesson |
|---|---|---|
| [supabase/env.ts](../../src/lib/supabase/env.ts) | Local vs remote Supabase config | [5.4](../05-supabase/04-supabase-security.md) |
| [supabase/admin.ts](../../src/lib/supabase/admin.ts) | The service-role client: the only one that works after migration 012 | [5.4](../05-supabase/04-supabase-security.md) |
| [supabase/types.ts](../../src/lib/supabase/types.ts) | Generated `Database` types | [5.2](../05-supabase/02-data-model.md) |
| [supabase/paging.ts](../../src/lib/supabase/paging.ts) | `fetchAllPages`, `fetchInChunks` around the 1,000-row cap and URL length | [5.4](../05-supabase/04-supabase-security.md), [7.5](../07-features/05-memorization-progress-social.md) |
| [supabase/client.ts](../../src/lib/supabase/client.ts) 💀, [supabase/server.ts](../../src/lib/supabase/server.ts) 💀 | Anon-key clients from the hackathon; can't read anything now | [5.4](../05-supabase/04-supabase-security.md) |

### Games and multiplayer

| Path | What it does | Lesson |
|---|---|---|
| [game/question-generator.ts](../../src/lib/game/question-generator.ts) | Builds every question type; the answer leak lives here | [7.2](../07-features/02-question-generation.md), [P1](../09-capstone/01-answer-leak.md) |
| [game/state-machine.ts](../../src/lib/game/state-machine.ts) | Client game types (`GamePhase`, `RoundData`, ...) | [7.3](../07-features/03-multiplayer.md) |
| [data/trivia-questions.ts](../../src/lib/data/trivia-questions.ts) (+ `.json`) | The 93 trivia questions and their (biased) shuffle | [7.2](../07-features/02-question-generation.md) |
| [multiplayer/server.ts](../../src/lib/multiplayer/server.ts) | `invokeSupabaseEdgeFunction` with the server secret | [7.3](../07-features/03-multiplayer.md), [P3](../09-capstone/03-api-hardening.md) |
| [multiplayer/resolve-player.ts](../../src/lib/multiplayer/resolve-player.ts), [guest-session.ts](../../src/lib/multiplayer/guest-session.ts) | Who is calling: QF session or signed guest | [6.4](../06-auth-security/04-guests-and-trust.md), [P5](../09-capstone/05-branded-ids.md) |
| [multiplayer/round-client.ts](../../src/lib/multiplayer/round-client.ts), [room-settings.ts](../../src/lib/multiplayer/room-settings.ts) | Clock-skew-safe deadlines; re-export of the Edge timing rules | [7.3](../07-features/03-multiplayer.md) |
| [hooks/useGame.ts](../../src/lib/hooks/useGame.ts), [hooks/useRoom.ts](../../src/lib/hooks/useRoom.ts) | Polling the game and the roster | [3.3](../03-react/03-effects-and-refs.md), [7.3](../07-features/03-multiplayer.md) |

### Flashcards and the lexicon

| Path | What it does | Lesson |
|---|---|---|
| [corpus/lexical-db.ts](../../src/lib/corpus/lexical-db.ts) | Loads the 5 MB lexicon once in the browser | [7.4](../07-features/04-flashcards.md) |
| [corpus/canonicalization.ts](../../src/lib/corpus/canonicalization.ts), [verb-generator.ts](../../src/lib/corpus/verb-generator.ts), [qutrub-integration.ts](../../src/lib/corpus/qutrub-integration.ts) | Dictionary forms from corpus data; filling missing verb forms | [8.3](../08-testing-deployment/03-scripts.md) |
| [corpus/api-client.ts](../../src/lib/corpus/api-client.ts) 💀 | Old corpus API client | |
| [lexical/seed.ts](../../src/lib/lexical/seed.ts) | Batched upsert of the lexicon | [8.3](../08-testing-deployment/03-scripts.md) |
| [storage/flashcard-storage.ts](../../src/lib/storage/flashcard-storage.ts), [flashcard-storage-supabase.ts](../../src/lib/storage/flashcard-storage-supabase.ts) | The storage adapter: server first, localStorage for guests, account migration | [7.4](../07-features/04-flashcards.md) |
| [flashcard/queue.ts](../../src/lib/flashcard/queue.ts) | Daily queue with the 4 AM rollover | [7.4](../07-features/04-flashcards.md) |
| [flashcard/intervals.ts](../../src/lib/flashcard/intervals.ts), [fsrs/scheduler.ts](../../src/lib/fsrs/scheduler.ts), [sm2/scheduler.ts](../../src/lib/sm2/scheduler.ts) | One scheduling path; FSRS (ts-fsrs) and SM-2 | [7.4](../07-features/04-flashcards.md) |
| [flashcard/session-manager.ts](../../src/lib/flashcard/session-manager.ts), [stats.ts](../../src/lib/flashcard/stats.ts) | Hub summary, review sessions, undo; deck stats and the DST-safe streak | [7.4](../07-features/04-flashcards.md), [P2](../09-capstone/02-dates-and-hygiene.md) |
| [flashcard/intake-manager.ts](../../src/lib/flashcard/intake-manager.ts), [import-cards.ts](../../src/lib/flashcard/import-cards.ts) | Adding words by surah; repairing imported cards | [7.4](../07-features/04-flashcards.md) |
| [flashcard/auth-required.ts](../../src/lib/flashcard/auth-required.ts), [session-expiry.ts](../../src/lib/flashcard/session-expiry.ts) | 401 vs `SESSION_EXPIRED` handling | [7.4](../07-features/04-flashcards.md) |
| [flashcard/review-actions.ts](../../src/lib/flashcard/review-actions.ts), [shortcuts.ts](../../src/lib/flashcard/shortcuts.ts) | One review action at a time; the undo key | [7.4](../07-features/04-flashcards.md) |
| [flashcard/optional-pglite.ts](../../src/lib/flashcard/optional-pglite.ts), [verification/](../../src/lib/flashcard/verification) | Test helpers: optional PGlite, fake clock and browser, seeded RNG, parity and property tests | [8.1](../08-testing-deployment/01-how-tests-work.md) |
| [flashcard/demo-helper.ts](../../src/lib/flashcard/demo-helper.ts) 💀 | Adds demo cards | |
| [types/flashcard.ts](../../src/lib/types/flashcard.ts) | Card, review, preference types and defaults | [2.3](../02-typescript/03-generics-and-utility-types.md), [7.4](../07-features/04-flashcards.md) |

### Memorization, progress and social

| Path | What it does | Lesson |
|---|---|---|
| [memorization/storage.ts](../../src/lib/memorization/storage.ts), [types.ts](../../src/lib/memorization/types.ts) | Ratings and the retrying outbox | [7.5](../07-features/05-memorization-progress-social.md) |
| [progress/play-server.ts](../../src/lib/progress/play-server.ts) | Reads a player's game history for the dashboard | [7.5](../07-features/05-memorization-progress-social.md) |
| [progress/dashboard.ts](../../src/lib/progress/dashboard.ts), [utils.ts](../../src/lib/progress/utils.ts), [types.ts](../../src/lib/progress/types.ts) | The pure read model; `calculateDayStreak` has the DST bug | [7.5](../07-features/05-memorization-progress-social.md), [8.2](../08-testing-deployment/02-writing-a-test.md) |
| [social/friends.ts](../../src/lib/social/friends.ts), [invitations.ts](../../src/lib/social/invitations.ts), [qf-users.ts](../../src/lib/social/qf-users.ts) | Friend pairs, invitations (404 not 403), display names | [7.5](../07-features/05-memorization-progress-social.md), [P5](../09-capstone/05-branded-ids.md) |

### Shared types and UI tokens

| Path | What it does | Lesson |
|---|---|---|
| [types/](../../src/lib/types) (`verse`, `chapter`, `audio`, `verse-audio`, `search`, `game`, `index`) | Shared domain types | [2.1](../02-typescript/01-basic-types.md) |
| [ui/colors.ts](../../src/lib/ui/colors.ts) | Semantic colour tokens | [3.5](../03-react/05-rendering-performance-styling.md) |

## `src/components` and `src/contexts`

| Path | What it does | Lesson |
|---|---|---|
| [layout/Header.tsx](../../src/components/layout/Header.tsx), [Footer.tsx](../../src/components/layout/Footer.tsx) | Site chrome | [3.1](../03-react/01-components-jsx-props.md) |
| [legal/PrivacyGate.tsx](../../src/components/legal/PrivacyGate.tsx), [ConsentChoice.tsx](../../src/components/legal/ConsentChoice.tsx), [LegalPage.tsx](../../src/components/legal/LegalPage.tsx) | Age and consent gate; legal page layout | [6.6](../06-auth-security/06-privacy.md) |
| [quran/*](../../src/components/quran) | Verse display, Mushaf view, audio player, surah cards, page navigator | [7.1](../07-features/01-quran-reader.md) |
| [quran/verse-player/*](../../src/components/quran/verse-player) | Verse-by-verse player bar, buttons, reciter menus, settings | [7.1](../07-features/01-quran-reader.md) |
| [contexts/VersePlayerContext.tsx](../../src/contexts/VersePlayerContext.tsx) | Shares one verse player across the page | [3.4](../03-react/04-context-and-custom-hooks.md) |
| [flashcard/FlashcardReview.tsx](../../src/components/flashcard/FlashcardReview.tsx) | The review card, Hans Wehr panel (DOMPurify), verse lookup | [7.4](../07-features/04-flashcards.md), [P4](../09-capstone/04-security-headers.md) |
| [social/UserInvitePicker.tsx](../../src/components/social/UserInvitePicker.tsx) | Choosing friends to invite | [7.5](../07-features/05-memorization-progress-social.md) |
| [search/SearchBar.tsx](../../src/components/search/SearchBar.tsx) | Search input | [3.2](../03-react/02-state-and-events.md) |
| [ui/Button.tsx](../../src/components/ui/Button.tsx), [Spinner.tsx](../../src/components/ui/Spinner.tsx), [BookmarkButton.tsx](../../src/components/ui/BookmarkButton.tsx), [Skeleton.tsx](../../src/components/ui/Skeleton.tsx) 💀 | Small UI pieces | [3.1](../03-react/01-components-jsx-props.md) |
| [ServiceWorkerRegister.tsx](../../src/components/ServiceWorkerRegister.tsx), [SiteAnalytics.tsx](../../src/components/SiteAnalytics.tsx) | Registers `sw.js`; Vercel Analytics with redacted URLs | [6.6](../06-auth-security/06-privacy.md) |

## `supabase/`

| Path | What it does | Lesson |
|---|---|---|
| [migrations/](../../supabase/migrations) | 18 migrations from the initial schema to the review limits; note the `0021`/`0071` ordering quirk | [5.3](../05-supabase/03-migrations.md), [8.4](../08-testing-deployment/04-build-deploy.md) |
| [migrations/012_revoke_client_grants.sql](../../supabase/migrations/012_revoke_client_grants.sql) | Locks the anon and authenticated roles out | [5.4](../05-supabase/04-supabase-security.md) |
| [migrations/014_multiplayer_atomic_transitions.sql](../../supabase/migrations/014_multiplayer_atomic_transitions.sql) | Race-safe `mp_*` functions with deadlines | [5.5](../05-supabase/05-functions-transactions.md), [7.3](../07-features/03-multiplayer.md) |
| [functions/*/index.ts](../../supabase/functions) | Six Deno Edge Functions, one per multiplayer action | [7.3](../07-features/03-multiplayer.md) |
| [functions/_shared/server-auth.ts](../../supabase/functions/_shared/server-auth.ts) | Constant-time check of the server secret | [6.4](../06-auth-security/04-guests-and-trust.md) |
| [functions/_shared/multiplayer-rpc.ts](../../supabase/functions/_shared/multiplayer-rpc.ts) | SQL status → HTTP reply maps; `toRoundRows` | [7.3](../07-features/03-multiplayer.md), [P1](../09-capstone/01-answer-leak.md) |
| [functions/_shared/game-state.ts](../../supabase/functions/_shared/game-state.ts) | Advancing a game and reassigning the host when players leave | [7.3](../07-features/03-multiplayer.md), [P6](../09-capstone/06-feature-play-again.md) |
| [functions/_shared/room-settings.ts](../../supabase/functions/_shared/room-settings.ts), [supabase-admin.ts](../../supabase/functions/_shared/supabase-admin.ts) | Timing rules; the admin client | [7.3](../07-features/03-multiplayer.md) |
| [functions/_shared/question-generator.ts](../../supabase/functions/_shared/question-generator.ts) 💀 | Old Deno copy of the generator | [7.2](../07-features/02-question-generation.md) |
| [operations/](../../supabase/operations) | Cron schedule and the read-only release check | [8.4](../08-testing-deployment/04-build-deploy.md) |
| [config.toml](../../supabase/config.toml) | Local stack settings, `max_rows = 1000` | [5.4](../05-supabase/04-supabase-security.md) |

## `scripts/`

All 14 scripts are covered in [8.3](../08-testing-deployment/03-scripts.md), with a "safe to run?" column.

## Tests

Tests sit next to their modules as `*.test.ts` (22 files) and run from [scripts/run-progress-tests.ts](../../scripts/run-progress-tests.ts). See [8.1](../08-testing-deployment/01-how-tests-work.md).
