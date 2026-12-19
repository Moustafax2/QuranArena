# Module 07 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** The reader and the bookmarks feature both call Quran Foundation APIs. Name the OAuth flow each uses, whose permission it represents, and where its token is stored.

**2.** Why do the audio metadata requests go through Next.js route handlers instead of the browser calling QF directly?

**3.** `getVersesByChapter` fetches pages 2 to N with `Promise.all`. Give one advantage and one consequence of that choice.

**4.** Why is `[...arr].sort(() => Math.random() - 0.5)` not a fair shuffle, and what does the repo use instead?

**5.** The state route never sends `correct_verse_key` for an open round. Explain how a player can still find the correct answer, for multiple-choice and for fill-in-the-blank, and how to fix it.

**6.** Nothing on the server runs on a timer. What ends a round whose deadline passes with nobody answering, and why is it safe that this runs many times per second?

**7.** A player's phone clock is 40 seconds fast. Why does their countdown still match the server's deadline?

**8.** Why do the polling loops use `setTimeout` at the end of each request instead of `setInterval`?

**9.** A signed-in user's flashcard request gets a 401. Under what condition does the storage layer fall back to localStorage, and when does it throw `SessionExpiredError` instead? Why does the difference matter?

**10.** What makes a retried review upload and a retried memorization attempt safe from duplicates?

**11.** Why does the FSRS wrapper move due dates with `setDate(getDate() + days)` instead of adding `days × 24 h`?

**12.** Why does accepting someone else's invitation return 404 rather than 403?

**13.** Why do `data/hanswehr.sqlite` and the Muyassar JSON need to be listed in `next.config.ts`?
