# Module 01 checkpoint

Answer without running code first, then check with Node if you want. Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** What does each line print?

```js
const scores = { a: 0 };
console.log(scores.a || 10);
console.log(scores.a ?? 10);
console.log(scores.b?.total ?? "none");
```

**2.** What's wrong with this, and how do you fix it?

```js
async function load() {
  const response = fetch("/api/progress");
  const data = response.json();
  return data.events;
}
```

**3.** This function is supposed to add a player without changing the original state. It has a bug. What is it?

```js
function addPlayer(state, player) {
  const next = { ...state };
  next.players.push(player);
  return next;
}
```

**4.** Rewrite using `filter`, `map` and `reduce` (no loops): the total `points_awarded` across all *correct* answers.

```js
let total = 0;
for (const answer of answers) {
  if (answer.is_correct) total += answer.points_awarded;
}
```

**5.** `getChapter(id)` and `getVersesByChapter(id)` each take about 300 ms and don't depend on each other. Write the line that gets both results in about 300 ms total, destructured into `chapter` and `verses`.

**6.** `fetch` returned a response with status 500. Did the promise reject? What should your code check?

**7.** In [`src/lib/hooks/useRoom.ts`](../../src/lib/hooks/useRoom.ts), why is the next poll scheduled with `setTimeout` inside `finally`, rather than once with `setInterval(poll, 2000)`? Give two reasons.

**8.** What's the difference between these two imports, and which kind of export does each expect?

```js
import Header from "./Header";
import { Header } from "./Header";
```

**9.** Why do Quran Arena's API routes send `clientErrorMessage(error, "Could not save flashcards.")` to the browser rather than `error.message`?

**10.** Explain in your own words what this line from [`src/app/quran/surah/[id]/page.tsx`](../../src/app/quran/surah/%5Bid%5D/page.tsx) produces, step by step:

```js
const pageNumbers = [...new Set(verses.map((v) => v.page_number))].sort((a, b) => a - b);
```

## Advanced (after lesson 1.5)

**11.** Why does `/^\d{1,9}$/` need both `^` and `$`? Give an input that passes without them and is rejected with them.

**12.** In what order do these print, and why? `setTimeout(() => log("a")); Promise.resolve().then(() => log("b")); log("c");`

**13.** `new Date("2026-12-19").getDate()` returns 18 on a laptop in Toronto. Explain, and say how the flashcard queue avoids this kind of bug when it computes a study day.
