# Module 01 checkpoint answers

**1.** `10`, then `0`, then `"none"`. `||` treats `0` as falsy; `??` only replaces `null`/`undefined`; `scores.b` is `undefined`, so `?.` stops and `??` supplies `"none"`. (Lesson 1.1)

**2.** Both `fetch(...)` and `response.json()` return promises, and neither is awaited, so `response.json` is called on a Promise (TypeError: `response.json is not a function`). It also never checks `response.ok`. Fix:

```js
async function load() {
  const response = await fetch("/api/progress");
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  const data = await response.json();
  return data.events;
}
```
(Lesson 1.3)

**3.** Spread is shallow. `next.players` is the *same array* as `state.players`, so `push` changes the original state too. Fix: `return { ...state, players: [...state.players, player] };` (Lesson 1.2)

**4.**
```js
const total = answers
  .filter((a) => a.is_correct)
  .map((a) => a.points_awarded)
  .reduce((sum, p) => sum + p, 0);
```
(A single `reduce` with an `if` inside is also correct.) (Lesson 1.2)

**5.** `const [{ chapter }, { verses }] = await Promise.all([getChapter(id), getVersesByChapter(id)]);` Plain `const [chapter, verses] = ...` is also acceptable for this question. (Lesson 1.3)

**6.** No. `fetch` only rejects on network failure. A 500 still fulfills. Check `response.ok` (or `response.status`). (Lesson 1.3)

**7.** Any two of:
- If a request takes longer than 2 s, `setInterval` would start another one before the first finished, so requests could pile up and arrive out of order. Scheduling at the end guarantees only one request at a time.
- `finally` reschedules even after an error, so a single failed request doesn't stop polling.
- It checks `cancelled` before scheduling, so polling stops cleanly when the page is left.
(Lessons 1.1 and 1.3)

**8.** The first imports the module's **default** export (and could name it anything). The second imports a **named** export called exactly `Header`. In this repo [`src/components/layout/Header.tsx`](../../src/components/layout/Header.tsx) uses a named export, which is why [`layout.tsx`](../../src/app/layout.tsx) writes `import { Header } from ...`. (Lesson 1.4)

**9.** Raw error messages from the database or upstream APIs can leak internal details (table names, URLs, configuration). `clientErrorMessage` sends only messages written for users (`PublicError`) and logs everything else on the server. (Lesson 1.4)

**10.** `verses.map(...)` gives each verse's Mushaf page number (with repeats, e.g. `[1, 1, 1, 2, 2]`); `new Set(...)` removes duplicates; `[...set]` turns it back into an array; `.sort((a, b) => a - b)` sorts numerically ascending. Result: the list of distinct pages the surah appears on, e.g. `[1, 2]`. (Lesson 1.2)

Score: 8 or more, move on. Below 7, reread the lessons named next to the ones you missed.

## Advanced

**11.** Without anchors, `.test()` passes if the digits appear *anywhere*, so `"12abc"` or `"x7"` would pass. `^` and `$` require the whole string to be 1 to 9 digits. (Lesson 1.5)

**12.** `c`, `b`, `a`. `c` is synchronous. The `.then` callback is a microtask, which runs as soon as the current script finishes. The timeout is a macrotask, which waits until all microtasks are done. (Lesson 1.5)

**13.** A date-only ISO string is parsed as midnight **UTC**, which is 7 PM on the 18th in Toronto, and `getDate()` reads the local day. The queue works from a real `Date` and local-time methods (`setHours(4, 0, 0, 0)`, `setDate(getDate() - 1)`), never from date-only strings, and uses calendar methods rather than subtracting 24 hours so DST days are handled. (Lesson 1.5)
