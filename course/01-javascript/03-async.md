# 1.3 Asynchronous JavaScript

Almost everything interesting Quran Arena does involves waiting: for the Quran API to send verses, for the database to save a flashcard review, for the multiplayer server to score an answer. JavaScript handles waiting with *asynchronous* code. This lesson is the one most worth rereading.

## Concept: JavaScript runs one thing at a time

JavaScript (in the browser and in Node.js) has a single thread. It can only execute one line at a time. If a network request blocked that thread for 300 ms, the whole page would freeze: no scrolling, no clicks, no animations.

So slow operations don't block. You *start* them, hand over a function to run when they finish, and carry on. When the result arrives, the **event loop** runs your function as soon as the thread is free.

```js
console.log("1");
setTimeout(() => console.log("2"), 0);   // run this later, after at least 0 ms
console.log("3");
// Prints: 1, 3, 2
```

Even with a 0 ms delay, `"2"` prints last: the callback goes to a queue and only runs once the current code has finished.

```mermaid
flowchart LR
    Code["Your code runs<br/>top to bottom"] -->|"starts fetch / timer"| Env["Browser or Node<br/>does the waiting"]
    Env -->|"finished: queue the callback"| Queue["Task queue"]
    Queue -->|"thread is free:<br/>run next callback"| Code
```

## Concept: Promises

A **Promise** is an object representing a value that isn't ready yet. It's in one of three states:

- **pending**: still waiting,
- **fulfilled**: finished with a value,
- **rejected**: failed with an error.

`fetch` returns a Promise:

```js
const p = fetch("https://api.quran.com/api/v4/chapters/1");
console.log(p);        // Promise { <pending> }
```

The older way to use the value is `.then()` and `.catch()`:

```js
fetch("https://api.quran.com/api/v4/chapters/1")
  .then((response) => response.json())        // .json() also returns a Promise
  .then((data) => console.log(data.chapter.name_simple))
  .catch((error) => console.error("failed", error));
```

The repo rarely chains `.then` like this. It uses `async`/`await`, which is the same thing with nicer syntax.

## Concept: `async` and `await`

- Put `async` before a function, and it always returns a Promise.
- Inside an `async` function, `await somePromise` pauses *that function* until the promise settles, then gives you its value (or throws its error). The rest of the program keeps running in the meantime.

```js
async function getSurahName(id) {
  const response = await fetch(`https://api.quran.com/api/v4/chapters/${id}`);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  const data = await response.json();
  return data.chapter.name_simple;      // the Promise resolves with this
}

const name = await getSurahName(1);     // "Al-Fatihah"
```

Errors from awaited promises are caught with ordinary `try`/`catch`:

```js
try {
  const name = await getSurahName(999);
} catch (error) {
  console.error("Couldn't load surah:", error.message);
}
```

Two traps:

1. **Forgetting `await`.** `const data = response.json();` gives you a Promise, not the data. Then `data.chapter` is `undefined`. TypeScript catches most of these (Module 02), but it's still the most common async bug.
2. **`fetch` does not throw on HTTP errors.** A 404 or 500 response still *fulfills* the promise. Only network failures reject it. You must check `response.ok` (true for status 200 to 299) yourself. Every fetch in this repo does.

### In Quran Arena

[`src/lib/game/question-generator.ts#L71-L97`](../../src/lib/game/question-generator.ts#L71-L97), `fetchVersePage`, is a textbook example. Types removed:

```js
async function fetchVersePage(path, page, includeWords) {
  const params = new URLSearchParams({
    language: "en",
    fields: "text_uthmani,page_number,juz_number",
    per_page: "300",
    page: String(page),
  });
  if (includeWords) {
    params.set("words", "true");
    params.set("word_fields", "text_uthmani,translation_text");
  }

  const res = await fetch(`${QURAN_API}${path}?${params.toString()}`, {
    next: { revalidate: 3600 },     // a Next.js caching option, Module 04
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Quran verses (${res.status})`);
  }
  return await res.json();
}
```

`URLSearchParams` builds the `?language=en&fields=...` part of the URL and escapes special characters for you. Never build query strings by gluing user input into a URL by hand.

## Concept: running things in parallel with `Promise.all`

`await` in a row runs things **one after another**:

```js
const chapter = await getChapter(1);          // wait ~200ms
const verses  = await getVersesByChapter(1);  // then wait another ~200ms
```

If the two don't depend on each other, start both and wait for both:

```js
const [chapter, verses] = await Promise.all([
  getChapter(1),
  getVersesByChapter(1),
]);   // ~200ms total
```

`Promise.all` takes an array of promises and gives back one promise for an array of their results, **in the same order**. If any one rejects, the whole thing rejects with that error.

```mermaid
gantt
    dateFormat X
    axisFormat %L ms
    section Sequential
    getChapter         :0, 200
    getVersesByChapter :200, 400
    section Promise.all
    getChapter         :0, 200
    getVersesByChapter :0, 200
```

### In Quran Arena

- [`src/app/quran/surah/[id]/page.tsx#L19-L22`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L19-L22) loads a surah's info and its verses in parallel, as in the example.
- [`src/lib/game/question-generator.ts#L119-L131`](../../src/lib/game/question-generator.ts#L119-L131), `fetchVerses`, handles a paginated API. It has to fetch page 1 first to learn how many pages there are (`total_pages`), then fetches pages 2 to N all at once:

  ```js
  const firstPage = await fetchVersePage(path, 1, false);
  const totalPages = firstPage.pagination?.total_pages ?? 1;
  const remainingPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => fetchVersePage(path, i + 2, false))
  );
  return [firstPage, ...remainingPages]
    .flatMap((response) => response.verses)
    .map(normalizeVerse);
  ```

  `Array.from` builds an array of promises (for pages 2, 3, ...), `Promise.all` waits for all of them, then `flatMap` merges every page's `verses` array into one long list. Combine this with lesson 1.2 and every line should make sense.

## Concept: async functions calling themselves (retry)

[`src/lib/quran/client.ts#L105-L136`](../../src/lib/quran/client.ts#L105-L136), `fetchWithAuth`, calls the Quran Foundation API with an access token. Tokens expire. If the API answers 401 (Unauthorized), it clears the cached token and tries exactly once more:

```js
if (response.status === 401 && retryOnUnauthorized) {
  clearQuranFoundationAccessTokenCache();
  return fetchWithAuth(url, path, options, false);   // false: don't retry again
}
```

The `false` on the second call is what stops an infinite loop if the API keeps answering 401. Whenever you write a retry, ask "what stops this?"

## Concept: timers and polling

- `setTimeout(fn, ms)` runs `fn` once after `ms` milliseconds and returns an id.
- `clearTimeout(id)` cancels it.
- `setInterval(fn, ms)` runs `fn` repeatedly; `clearInterval(id)` stops it.

**Polling** means asking the server "anything new?" on a timer. Quran Arena's multiplayer uses polling rather than a live connection: the lobby asks every 2 seconds and an active game every 1 second.

[`src/lib/hooks/useRoom.ts#L12-L22`](../../src/lib/hooks/useRoom.ts#L12-L22):

```js
async function poll() {
  try {
    const response = await fetch(`/api/multiplayer/state?room=${encodeURIComponent(roomId)}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Room unavailable or membership expired.");
    const data = await response.json();
    if (!cancelled) { setPlayers(data.players); setIsConnected(true); setError(null); }
  } catch (e) {
    if (!cancelled) { /* show the error */ }
  } finally {
    if (!cancelled) timer = setTimeout(poll, 2000);
  }
}
void poll();
```

Things to notice:

- It uses `setTimeout` at the *end* of each poll rather than `setInterval`. That way, if one request takes 5 seconds, requests never pile up on top of each other: the next one is only scheduled once the current one has finished.
- `finally` runs whether the `try` succeeded or threw, so polling keeps going after an error.
- `encodeURIComponent(roomId)` makes the room id safe to put in a URL.
- `void poll()` calls the async function without awaiting it. `void` just tells readers (and the linter) "I'm deliberately not waiting for this."
- `cancelled` is the closure from lesson 1.1: it stops the loop when the component goes away.

You'll come back to this exact code in Module 03 (`useEffect`) and Module 07 (multiplayer).

## Concept: never-failing wrappers

Sometimes you want to know *whether* something failed without a `try`/`catch` around it. [`src/lib/settle.ts`](../../src/lib/settle.ts), which you saw in lesson 1.1, turns "returns or throws" into "always returns `{ ok, value }` or `{ ok, error }`". Its comment explains why: a React tooling rule. A smaller version of the same idea appears in many API routes:

```js
// from src/app/api/auth/qf/bookmarks/route.ts#L42
const body = await request.json().catch(() => null);
```

If the request body isn't valid JSON, `.json()` rejects; `.catch(() => null)` turns that into `null`, and the route then answers 400 instead of crashing.

## Exercises

**1.3.1** Predict the output order, then run it:

```js
console.log("A");
setTimeout(() => console.log("B"), 0);
Promise.resolve().then(() => console.log("C"));
(async () => {
  console.log("D");
  await null;
  console.log("E");
})();
console.log("F");
```

(You'll likely get one wrong. Look up "microtasks vs macrotasks" and write down the rule in one sentence. Promise callbacks are *microtasks* and run before timer callbacks.)

**1.3.2** In `misc/course-playground/fetch.mjs`, using the public API `https://api.quran.com/api/v4`, write `async function getSurahName(id)` as above, and then:
- Fetch surahs 1, 2 and 3 **sequentially** and time it with `console.time("seq")` / `console.timeEnd("seq")`.
- Fetch them with `Promise.all` and time that.
- Call it with id `999` and handle the error with `try`/`catch`. What status does the API return?

**1.3.3** In the playground, write a `poll` loop like `useRoom`'s that fetches `https://api.quran.com/api/v4/chapters/1` every 2 seconds and prints the time, plus a `stop()` function that cancels it with a `cancelled` flag and `clearTimeout`. Call `setTimeout(stop, 7000)` and check that it stops after about three requests.

**1.3.4** Look at `fetchWithAuth` in [`src/lib/quran/client.ts#L105-L136`](../../src/lib/quran/client.ts#L105-L136). Answer: what does the function do when the response is a 500? Where does that error go next? (Follow the call chain upward: `quranContentGet` then [`src/lib/api/client.ts`](../../src/lib/api/client.ts) then [`src/lib/api/chapters.ts`](../../src/lib/api/chapters.ts). What does `getChapter` do with a 404, specifically?)

**1.3.5** Short answer: in [`src/lib/hooks/useGame.ts`](../../src/lib/hooks/useGame.ts), how often does a game poll? Why might a game poll faster than the lobby?

---

Next: [1.4 Modules, errors and classes](04-modules-errors-classes.md)
