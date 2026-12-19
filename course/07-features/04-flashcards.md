# 7.4 Flashcards: lexicon, storage, queues and schedulers

The flashcard trainer teaches Quranic Arabic vocabulary with spaced repetition: you pick a surah, mark which of its words you know, and review the rest on a schedule that shows each card just before you'd forget it. It's the part of the codebase with the most careful engineering (and the most audit comments). This lesson covers the four layers: where the words come from, where the cards are stored, how the day's queue is built, and the two scheduling algorithms.

```mermaid
flowchart TD
    subgraph Build["Build time (operator)"]
        M["public/data/quranic-corpus-morphology-0.4.txt"] --> S["scripts/build-lexical-db.ts"]
        S --> L["public/data/lexical-db.json<br/>(about 5.5 MB)"]
    end
    subgraph Browser
        L --> LD["lexical-db.ts<br/>loadLexicalDB()"]
        LD --> IN["intake: pick surah,<br/>mark Known / Learning"]
        IN --> ST["flashcard-storage-supabase.ts"]
        ST --> Q["queue.ts: today's queues"]
        Q --> SM["session-manager.ts"]
        SM --> SCH["FSRS or SM-2"]
        SCH --> ST
    end
    ST -->|"signed in"| API["/api/flashcards/*"] --> DB[("user_flashcards<br/>review_log<br/>user_preferences")]
    ST -->|"guest (401)"| LS["localStorage"]
```

## 1. The lexicon

Every word in the Quran, grouped by **lemma** (dictionary form) and **root**, with meanings and example verses, is built offline from the Quranic Arabic Corpus morphology file by [`scripts/build-lexical-db.ts`](../../scripts/build-lexical-db.ts) (Module 08), using the normalization in [`src/lib/corpus/canonicalization.ts`](../../src/lib/corpus/canonicalization.ts). The result, `public/data/lexical-db.json`, is a static file served as-is.

The browser loads it once per page with [`loadLexicalDB` L12-L26](../../src/lib/corpus/lexical-db.ts#L12-L26), again with a shared in-flight promise so concurrent callers trigger one 5.5 MB download, and with failures thrown rather than silently replaced by sample data (the comment at L8-L10 records that it used to do that).

Card ids reference lexicon ids (`v_<root>_<lemma prefix>` for verbs, etc.). If the lexicon is rebuilt and ids change, existing cards would point at nothing, so `getWordById` (L34 onward) falls back to matching on root **and** lemma prefix, and only if the match is unique: "otherwise the card would silently show a different word." Ambiguity is treated as "not found," which is the safe failure.

There's also a server-side copy in the `lexical_entries` table, seeded from the same JSON by [`src/lib/lexical/seed.ts`](../../src/lib/lexical/seed.ts) via an operator script. The comment at L4-L6 is a security note: seeding used to be an unauthenticated POST route (audit M1).

## 2. Intake

[`src/lib/flashcard/intake-manager.ts`](../../src/lib/flashcard/intake-manager.ts) turns a surah into cards. `addWordsToBank` (L50-L88) creates one card per word with a new FSRS state, records where the word was met (surah, ayah, page, juz) for the card's context line, and stores them with **one** request (`addFlashcards`). Words marked "Known" are stored too, with status `KNOWN_NOT_IN_BANK`, purely so intake doesn't offer them again; `isStudyCard` in the queue excludes them.

A small detail with a big comment (L60-L63): each card's `created_at` is `batchStart + index` milliseconds. The server sorts by `created_at, id`; with identical timestamps the order would follow random UUIDs and words would appear shuffled.

## 3. Storage: one interface, two backends

The rest of the app calls functions like `getFlashcards()`, `updateFlashcard()`, `saveReviewLog()` from [`src/lib/storage/flashcard-storage-supabase.ts`](../../src/lib/storage/flashcard-storage-supabase.ts) without knowing where data lives. Inside, every call tries the server first:

```ts
export async function getFlashcards(): Promise<UserFlashcard[]> {
  const rows = await apiFetch<RawCard[]>("/api/flashcards/cards");
  if (rows === null) return withLegacySM2States(await localFlashcardStorage.getFlashcards());
  return withLegacySM2States(rows.map(hydrateCard));
}
```

`apiFetch` returns `null` on a guest's 401, and the call falls back to [`flashcard-storage.ts`](../../src/lib/storage/flashcard-storage.ts), the localStorage implementation with the same function names. That's the **adapter** (or strategy) pattern: one interface, interchangeable implementations.

The hard part is the boundary between the two, and the code handles three cases you might not think of:

**A signed-in user's session expires mid-study.** If the code fell back to localStorage, their reviews would quietly go into the browser instead of their account, splitting their data. So [`apiFetchReply` L192-L212](../../src/lib/storage/flashcard-storage-supabase.ts#L192-L212) distinguishes a guest's plain 401 from a 401 with `code: "SESSION_EXPIRED"` (set by the server when the request carried a session cookie it can no longer use, [`auth-required.ts`](../../src/lib/flashcard/auth-required.ts), lesson 6.1) and throws `SessionExpiredError`, which the UI turns into "sign in again."

**A guest signs in.** Their localStorage deck should move to the account once. [`migrateFromLocalStorage` L741-L816](../../src/lib/storage/flashcard-storage-supabase.ts#L741-L816) uploads cards, then reviews, then preferences, marking each step done separately in localStorage. Why separately? The comment explains a real bug: when a later step kept failing, the whole migration re-ran on every visit, and the cards step re-applied the device's **old** card states over newer account progress. Making each step run at most once fixed it. Cards the server refuses are kept on the device and reported rather than lost.

**Retries.** Uploads are **idempotent**: reviews have client-generated UUIDs and the server inserts with `onConflict: "id", ignoreDuplicates: true` ([reviews route L138](../../src/app/api/flashcards/reviews/route.ts#L138)); cards upsert on `(user_id, word_id)`. A retry after a lost response can't create duplicates.

The reviews route has one more authorization detail worth copying (L99-L118): the client sends `card_id`, but the server ignores it and looks up **the caller's own card** for that `word_id`. A review can never be attached to someone else's card, whatever the client sends. Same principle as `player_id` in lesson 6.4.

## 4. The day's queue

[`src/lib/flashcard/queue.ts`](../../src/lib/flashcard/queue.ts) follows Anki's v3 scheduler conventions, listed in its header comment (L1-L14). The essentials:

- **The day starts at 4 AM local time** (`DAY_ROLLOVER_HOUR`, `getDayStart`, lesson 1.5), so a late-night session counts toward the evening's day.
- **Three queues**: new, learning (short steps measured in minutes) and review (measured in days). `getQueueKind` (L49-L65) decides per card and per algorithm.
- **Review cards are due for the whole day** they fall on, not from the exact timestamp.
- **Daily limits** (`daily_new_cards_limit`, `daily_review_cards_limit` in preferences) count everything studied since the rollover, across sessions, from the review log.
- **Learn-ahead**: when nothing else is left, a learning card due within 20 minutes (`LEARN_AHEAD_MS`, L26) may be shown early.

[`createReviewSession` in session-manager.ts L148-L175](../../src/lib/flashcard/session-manager.ts#L148-L175) builds a session from today's queues, capped at `session_size`. `reviewCard` (L200 onward) schedules the answer with the active algorithm, saves the new state and a review-log entry, and accepts a `logId` so a retried save reuses the same id (the comment at L194-L199). `undoReview` restores the previous state and deletes the log entry.

## 5. Two schedulers

Users choose between two algorithms in settings. Both take a card state and a rating (1 Again, 2 Hard, 3 Good, 4 Easy) and return the next state and due date.

### SM-2 ("Classic")

[`src/lib/sm2/scheduler.ts`](../../src/lib/sm2/scheduler.ts) is SM-2 as modified by Anki. The header comment (L1-L27) is worth reading for another reason: it carries the copyright notice SuperMemo requires and says the code was written from Anki's **documentation**, not its code (a clean-room implementation, which matters because Anki is AGPL-licensed).

The core of a review (L168-L176):

```ts
const hard = Math.max(current + 1, Math.round(current * HARD_INTERVAL));
const good = Math.max(hard + 1, Math.round((current + late / 2) * ease));
const easy = Math.max(good + 1, Math.round((current + late) * ease * EASY_BONUS));
```

Each card has an **ease** (starts at 2.5). Good multiplies the interval by the ease; Hard by 1.2 and lowers ease by 0.15; Easy multiplies by ease × 1.3 and raises it by 0.15; Again resets to relearning and lowers ease by 0.2, never below 1.3. `Math.max(prev + 1, ...)` guarantees each button gives at least one more day than the one before. `late` credits answering a card days after it was due: you remembered it longer than scheduled, so the next interval grows more.

### FSRS

[`src/lib/fsrs/scheduler.ts`](../../src/lib/fsrs/scheduler.ts) wraps the `ts-fsrs` library. FSRS (Free Spaced Repetition Scheduler) models each card's memory with two numbers, **stability** (days until recall probability drops to 90%) and **difficulty**, using 21 weights `w` fitted to millions of real reviews (L5-L14). You set a target retention (`request_retention: 0.9`) and it picks the interval at which you'd have a 90% chance of remembering. It generally needs fewer reviews than SM-2 for the same retention.

The wrapper's own code is mostly about making the library's output fit the app's rules:

- **Mapping types** both ways (L16-L74): the app's `FSRSCard` and `Rating` vs the library's `Card` and `Rating` enums. Keeping a library's types at the edge means a library upgrade touches one file.
- **`withinMaximum`** (L122-L125): ts-fsrs could schedule Good and Easy one and two days past the maximum interval; the app treats the maximum as a hard cap.
- **`onStudyDays`** (L136-L143): ts-fsrs adds `N × 24 hours`. Across a daylight-saving change that lands an hour off, which with a 4 AM rollover can move a card to the wrong study day. The fix keeps the wall-clock time and adds N **calendar** days (`setDate(getDate() + days)`), exactly the DST lesson from 1.5.
- **Seeded fuzz** (L98-L101): FSRS adds small random "fuzz" to intervals so cards learned together don't stay clumped. Seeding the randomness with the card id and review count makes the interval previewed on a button identical to the one actually scheduled when you press it.

Labels like "verification D1", "D8" and "N3" refer to findings from the flashcard verification work recorded in [`docs/`](../../docs/) (the `flashcards-on-main-*.md` reports; the file `docs/flashcard-verification-plan.md` that some comments cite is not in the repo, so search the reports for the label). Module 08 covers the tests that guard them.

## Exercises

**7.4.1** In the playground, import nothing and copy `scheduleSM2Review`'s review branch. Start a review card at interval 10, ease 2.5, and press Good five times on time. List the intervals. Then do Hard, Good, Easy from the same start and check the "at least one more day" rule.

**7.4.2** Trace what happens, file by file, when a guest with 30 cards in localStorage signs in and opens the flashcards hub. Which requests are made, in what order, and which localStorage keys change?

**7.4.3** A signed-in user's session expires while they're mid-session with the review screen open. They press Good. Follow the request: what does the server return, what does `apiFetchReply` do, and what does the user see? Why would falling back to localStorage here be a bug?

**7.4.4** Using `TZ=America/Toronto`, pass a review card with `scheduled_days = 3` reviewed at `2026-03-07T22:00` through `onStudyDays`. What due date comes out, and what would plain `+ 3 × 24 h` have given? Which study day is each?

**7.4.5** Find the one place in the review route where client input decides which database row is written, and explain why `word_id` is safe to trust there and `card_id` isn't.

**7.4.6** Skim the headings of `docs/flashcards-on-main-system-verification.md` and `docs/flashcards-on-main-verification.md`. Pick one finding (a "D" or "N" number) and find both the fix in `src/` and the test that guards it.

---

Next: [7.5 Memorization, progress, friends and dictionaries](05-memorization-progress-social.md)
