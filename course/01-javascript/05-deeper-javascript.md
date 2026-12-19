# 1.5 Deeper JavaScript: the parts that cause real bugs

Lessons 1.1 to 1.4 cover the JavaScript you need to read the repo. This lesson covers what you need to **write and debug** it at an advanced level: regular expressions, how `this` and prototypes really work, iteration and generators, the exact order async code runs in, dates and time zones, and numbers. Each section is anchored to real code, and each has a trap that has caused real bugs somewhere.

Do this lesson after Module 04 or 05 if you prefer; it's numbered 1.5 because it's pure JavaScript, not because it's easy.

## Regular expressions

A regular expression (regex) is a small pattern language for matching text. In JavaScript you write one between slashes: `/pattern/flags`.

### Reading a regex

Take the whole-number check in [`src/lib/api-validation.ts` L27](../../src/lib/api-validation.ts#L27):

```js
if (!/^\d{1,9}$/.test(value)) return null;
```

| Piece | Meaning |
|---|---|
| `^` | start of the string |
| `\d` | one digit, 0-9 |
| `{1,9}` | the previous thing, 1 to 9 times |
| `$` | end of the string |

So: "the entire string is 1 to 9 digits." Without `^` and `$`, `"12abc"` would pass because it *contains* digits. **Anchors are the most commonly forgotten part of a validation regex.** Why 9 digits? 999,999,999 is far below `Number.MAX_SAFE_INTEGER` and below 2³¹, so `Number(value)` is always exact and fits a Postgres `integer`. `"1e3"`, `" 12"`, `"-1"` and `"1.5"` are rejected, all of which `Number()` alone would accept or mangle (`Number("1e3")` is 1000, `Number("")` is 0).

The building blocks:

| Syntax | Matches |
|---|---|
| `.` | any character except newline |
| `\d` `\w` `\s` | digit, word char (`[A-Za-z0-9_]`), whitespace; capitals `\D` `\W` `\S` are the opposites |
| `[abc]` `[a-f0-9]` `[^,]` | one of these; a range; anything **except** |
| `*` `+` `?` `{n,m}` | 0+, 1+, 0 or 1, n to m times |
| `(...)` | a group (also captures what it matched) |
| `(?:...)` | a group that doesn't capture |
| `a\|b` | a or b |
| `(?=...)` `(?!...)` | lookahead: followed by / not followed by, without consuming |
| `(?<=...)` `(?<!...)` | lookbehind: preceded by / not preceded by |

Flags after the closing slash: `g` (all matches, not just the first), `i` (ignore case), `u` (Unicode mode), `m` (`^`/`$` match at line breaks).

### Repo examples, from easy to hard

```js
/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i     // api-validation.ts L79: a UUID, any case
value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")      // session.ts L31-L33: base64 → base64url
/^\/collections\/[^/]+\/bookmarks/                                     // user-api.ts L50: /collections/<anything but slash>/bookmarks
query.replace(/[%_,]/g, " ")                                           // friends.ts L202: strip SQL LIKE wildcards
past.replace(/[\u064B-\u065F]/g, "")                                   // verb-generator.ts L32: remove Arabic diacritics
```

In the base64url one, `\/` is an escaped slash (a bare `/` would end the regex) and `\+` an escaped plus (a bare `+` means "one or more").

The friends one is a **security** regex. The search box's text goes into `ilike("display_name", "%" + text + "%")`. In SQL `LIKE`, `%` means "anything" and `_` means "any one character". Without stripping them, typing `%` would match every player. It's the same idea as SQL injection, at a smaller scale: user text must not be able to change the *meaning* of a pattern.

The Arabic one uses a Unicode **range**. `\u064B` to `\u065F` are the combining marks (fatha, kasra, damma, sukun, shadda, tanwin and others). `"ذَهَبَ".replace(/[\u064B-\u065F]/g, "")` gives `"ذهب"`, the bare root letters.

Now the hardest one in the repo, [`FlashcardReview.tsx` L446](../../src/components/flashcard/FlashcardReview.tsx#L446):

```js
/(?<![<>/\w])(II|III|IV|VI|VII|VIII|IX|X|V)(?=\s)/g
```

Read it piece by piece: *not preceded by* `<`, `>`, `/` or a word character; then a Roman numeral (verb form II to X); *followed by* whitespace, which isn't consumed. It finds plain-text " IV " in a dictionary entry so it can be bolded, while skipping numerals already inside `<b>IV</b>` (preceded by `>`) or inside words. About the order of alternatives: the engine tries them left to right and takes the first that lets the *whole* pattern match. Without the lookahead, `II|III` would match just the `II` of `III`, which is why order usually matters (put longer alternatives first). Here the lookahead `(?=\s)` rejects `II` when the next character is `I`, so the engine backtracks and tries the next alternative. Exercise 1.5.2 asks you to test that claim.

### Traps

**The `g` flag makes `.test()` stateful.** A regex with `g` remembers `lastIndex` between calls:

```js
const re = /a/g;
re.test("a");   // true   (lastIndex becomes 1)
re.test("a");   // false  (starts searching at index 1, finds nothing, resets to 0)
re.test("a");   // true
```

Never use `g` on a regex you store in a constant and call `.test()` on. The repo's stored regexes (`UUID`) correctly have no `g`.

**`\d` is ASCII-only** without the `u` flag plus Unicode property escapes. `/^\d+$/.test("١٢")` (Arabic-Indic digits) is `false`. Here that's what we want, since `Number("١٢")` is `NaN`.

**Catastrophic backtracking (ReDoS).** Patterns with nested quantifiers like `/^(a+)+$/` can take exponential time on inputs like `"aaaaaaaaaaaaaaaaaaaaaaaa!"`. A regex that runs on user input in a server route can be used to freeze the server. Keep validation regexes simple and anchored, as the repo's are.

**Don't parse HTML with regex** for security. `question-generator.ts` L311 strips tags with `/<[^>]*>/g` to get plain text for a quiz, which is fine for display text from a trusted API. For rendering untrusted HTML, use a sanitizer (DOMPurify, lesson 6.5).

## `this`, prototypes and what `class` really is

### `this` is decided by the call, not the definition

For a regular `function` (and methods), `this` is whatever is to the left of the dot **at call time**:

```js
const player = {
  name: "Aisha",
  greet() { return `Salam, ${this.name}`; },
};
player.greet();              // "Salam, Aisha"  (this = player)
const g = player.greet;
g();                         // TypeError or "Salam, undefined"  (this = undefined in modules)
setTimeout(player.greet, 0); // same problem: the function is passed without its object
```

Arrow functions have **no `this` of their own**; they use the `this` of the surrounding code. That's why React code passes arrows (`onClick={() => submit(true)}`) and why you rarely see `.bind(this)` in modern code. The repo has no `.bind(` calls in `src/` at all: arrow functions and hooks replaced the need.

### Prototypes

Every object has a hidden link to another object, its **prototype**. When you read a property that isn't on the object, JavaScript follows the link, then that object's link, and so on: the **prototype chain**.

```js
const arr = [1, 2];
arr.map;                       // not on arr itself; found on Array.prototype
Object.getPrototypeOf(arr) === Array.prototype;              // true
Object.getPrototypeOf(Array.prototype) === Object.prototype; // true
```

`class` is syntax for setting up prototypes. These two are nearly equivalent:

```js
class Rng { constructor(seed) { this.state = seed; } next() { /* ... */ } }

function Rng(seed) { this.state = seed; }
Rng.prototype.next = function () { /* ... */ };
```

(The repo's real `Rng`, a seeded random generator for tests, is at [`src/lib/flashcard/verification/helpers.ts` L13-L33](../../src/lib/flashcard/verification/helpers.ts#L13-L33).)

### `instanceof` walks the chain

`err instanceof PublicError` asks "is `PublicError.prototype` anywhere on `err`'s prototype chain?" The repo relies on this to sort errors: `clientErrorMessage` ([public-error.ts L25-L29](../../src/lib/public-error.ts#L25-L29)), `isDefinitiveRefreshFailure` ([session.ts L200-L202](../../src/lib/qf-user/session.ts#L200-L202)).

Two consequences:

1. **The error classes set `this.name`** (for example `this.name = "QfRefreshRejectedError"`, [oidc.ts L62](../../src/lib/qf-user/oidc.ts#L62)). `instanceof` doesn't need it, but logs and stack traces print `name`, and without it every custom error shows as plain `Error`.
2. **`instanceof` breaks across copies of a class.** If the same module is loaded twice (two bundles, or a test that re-imports with mocks), each copy has its own prototype, and an error from one copy is not `instanceof` the other. That's why API boundaries usually compare a string `code` field rather than classes; `PublicError` carries `code` for that reason.

## Iteration and generators

### The iteration protocol

`for...of`, spread `[...x]` and destructuring work on any **iterable**: an object with a `[Symbol.iterator]()` method returning an iterator (an object with `next()` that returns `{ value, done }`). Arrays, strings, `Map`, `Set`, and `URLSearchParams` are all iterable.

```js
const it = ["a", "b"][Symbol.iterator]();
it.next();   // { value: "a", done: false }
it.next();   // { value: "b", done: false }
it.next();   // { value: undefined, done: true }
```

### Strings iterate by code point, `.length` and `.split("")` by UTF-16 unit

JavaScript strings are sequences of 16-bit units. Characters outside the Basic Multilingual Plane (most emoji) take two units:

```js
"👍🏽".length;            // 4
"👍🏽".split("").length;  // 4   (broken halves)
[..."👍🏽"].length;       // 2   (thumb + skin tone, still two code points)
"ذَهَبَ".length;          // 6   (3 letters + 3 diacritics, each one unit)
```

Arabic letters and harakat are all in the BMP, so `verb-generator.ts` L24's `root.replace(/\s/g, "").split("")` is safe for roots. It would not be safe for arbitrary user text. When you need "what a user sees as one character", use `Intl.Segmenter`.

### Deleting from a `Map` while iterating it

[`refreshOnce`, session.ts L272-L274](../../src/lib/qf-user/session.ts#L272-L274):

```js
for (const [token, entry] of sharedRefreshes) {
  if (entry.expiresAt <= now) sharedRefreshes.delete(token);
}
```

Is it safe to delete entries from a collection you're looping over? For `Map` and `Set`, **yes**, by specification: deleted entries not yet visited are skipped, and the loop continues correctly. For arrays, removing items with `splice` inside a `for` loop skips elements; filter into a new array instead.

### Generators

A generator function (`function*`) can pause at each `yield` and resume when the caller asks for the next value. It returns an iterator.

```js
function* range(start, end) {
  for (let i = start; i < end; i++) yield i;
}
[...range(1, 4)];   // [1, 2, 3]

function* verseKeys(chapter, count) {
  for (let v = 1; v <= count; v++) yield `${chapter}:${v}`;
}
for (const key of verseKeys(1, 7)) console.log(key);   // 1:1 ... 1:7
```

Values are produced **lazily**: nothing runs until someone asks. The repo's `src/` doesn't use generators today; you'll meet them in libraries and in Node streams (`for await (const chunk of stream)`, which uses async iterators, the same protocol with promises). Knowing them lets you read that code and gives you a tool for paging: an async generator that fetches page after page is a clean alternative to the loop in `fetchAllPages` (exercise 1.5.5).

## Exactly when async code runs

Lesson 1.3 introduced the event loop. Here's the precise model, which you need to reason about races.

There are two queues:

- **Macrotasks** (also just "tasks"): `setTimeout`, `setInterval`, I/O callbacks, UI events, incoming network data.
- **Microtasks**: promise reactions (`.then`, `.catch`, `.finally`, the code after `await`) and `queueMicrotask`.

The loop: run one macrotask to completion → run **all** microtasks, including ones added while running microtasks → (in browsers) maybe render → next macrotask.

```js
console.log("A sync start");
setTimeout(() => console.log("G timeout"), 0);
Promise.resolve().then(() => console.log("D then"));
queueMicrotask(() => console.log("E queueMicrotask"));
(async () => {
  console.log("B async fn, before await");
  await null;
  console.log("F after await");
})();
console.log("C sync end");
```

Output (run it):

```
A sync start
B async fn, before await
C sync end
D then
E queueMicrotask
F after await
G timeout
```

Points to notice: an `async` function runs **synchronously until its first `await`** (B prints before C). Everything after `await` is a microtask, queued in order. `setTimeout(..., 0)` is not "now"; it waits for every microtask.

### `queueMicrotask` in the repo

[`src/app/play/[roomId]/page.tsx` L1170-L1185](../../src/app/play/[roomId]/page.tsx#L1170-L1185) wraps several `setState` calls inside an effect in `queueMicrotask`, with a `cancelled` flag checked first. Deferring them to a microtask moves the state updates out of the effect's synchronous body (calling `setState` synchronously inside an effect causes an immediate extra render, and newer React lint rules flag it), while still running before the browser paints. The `cancelled` flag, set by the effect cleanup, makes sure a deferred update doesn't run after the effect was torn down. Microtask plus cancellation flag is a pattern worth recognizing.

### Promise combinators

| Combinator | Resolves when | Rejects when | Use for |
|---|---|---|---|
| `Promise.all([...])` | all fulfill (array of values) | **any** rejects (first error) | independent work that must all succeed |
| `Promise.allSettled([...])` | all finish | never | best effort, report each result |
| `Promise.race([...])` | the first to settle | the first to settle, if it rejected | timeouts (older style) |
| `Promise.any([...])` | the first to fulfill | all reject (`AggregateError`) | fastest of several mirrors |

`server-auth.ts` uses `Promise.all` to hash two values in parallel. Modern timeouts use `AbortSignal.timeout(ms)` passed to `fetch` ([oidc.ts L89](../../src/lib/qf-user/oidc.ts#L89)) instead of `Promise.race`, because aborting actually cancels the request rather than just ignoring its result.

### The shared in-flight promise

A promise can be awaited any number of times, and every awaiter gets the same result. So if you store the **promise** in a cache, not the value, later callers join the work that's already running:

```js
const inFlight = new Map();
function loadOnce(key, load) {
  if (inFlight.has(key)) return inFlight.get(key);
  const p = load(key).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}
```

This collapses ten simultaneous requests for the same thing into one. `refreshOnce` in [`session.ts` L268-L289](../../src/lib/qf-user/session.ts#L268-L289) is this pattern with extra rules (keep the result 5 seconds, share only with the same session, drop failures). Lesson 6.3 explains why each rule is there.

### `.then(onFulfilled, onRejected)` vs `.then().catch()`

`refreshOnce` uses the two-argument form (L283-L287). The difference: in `p.then(a).catch(b)`, `b` also catches errors thrown **by `a`**. In `p.then(a, b)`, `b` only handles `p` rejecting. Use the two-argument form when the handlers are alternatives, not a pipeline.

**Unhandled rejections.** A promise that rejects with nobody listening logs a warning in browsers and **crashes the process** in Node by default. `refreshOnce` attaches handlers to `entry.result` but also returns `entry.result` to the caller, who awaits it, so the rejection is handled. If you ever create a promise and don't return or await it, attach a `.catch`.

## Dates and time zones

### What a `Date` is

A `Date` is one number: milliseconds since 1970-01-01 00:00:00 **UTC**. It has no time zone. Methods interpret that number either in UTC (`getUTCHours`, `toISOString`) or in the **runtime's local zone** (`getHours`, `setHours`, `toString`). Your laptop's zone, a Vercel server's zone (UTC) and a user's phone's zone can all differ, so the same code gives different answers in different places.

```js
new Date(2026, 11, 19)     // December 19: months are 0-based, days aren't
new Date("2026-12-19")     // date-only ISO string = midnight UTC
new Date("2026-12-19T00:00") // date-time without zone = midnight LOCAL
```

Run `TZ=America/Toronto node -e 'console.log(new Date("2026-12-19").getDate())'`. It prints **18**: midnight UTC is 7 PM on the 18th in Toronto. Off-by-one-day bugs almost always come from mixing these.

### The repo's rules

- **Timestamps travel as ISO strings in UTC** (`new Date().toISOString()`), and Postgres stores them as `timestamptz`. Never send local-time strings to the server.
- **Durations are millisecond arithmetic.** `Date.parse(data.last_active_at) <= Date.now() - 86400000` ([guest-session.ts L12](../../src/lib/multiplayer/guest-session.ts#L12)) is "more than 24 hours ago", independent of zone.
- **"Days" for a learner are local.** The flashcard queue's day starts at **4 AM local time** ([`queue.ts` L23-L33](../../src/lib/flashcard/queue.ts#L23-L33)), so a review at 1 AM counts toward the previous day:

```js
export function getDayStart(now = new Date()) {
  const start = new Date(now);
  start.setHours(DAY_ROLLOVER_HOUR, 0, 0, 0);       // today 04:00 local
  if (now < start) start.setDate(start.getDate() - 1); // before 4 AM → yesterday 04:00
  return start;
}
```

`setDate(getDate() - 1)` handles month boundaries (`setDate(0)` means "last day of the previous month"), which is why it's used instead of subtracting 86,400,000 ms: on a daylight-saving change day, a local day is 23 or 25 hours long, and subtracting 24 hours lands at 3 AM or 5 AM.

- **Formatting uses `Intl`**: `new Intl.DateTimeFormat("en-CA", {...})` ([friends/page.tsx L70](../../src/app/friends/page.tsx#L70)). To compute a zone's offset at a moment without depending on the machine's zone, the test helpers use `formatToParts` with an explicit `timeZone` ([helpers.ts L88-L96](../../src/lib/flashcard/verification/helpers.ts#L88-L96)).

The **Temporal** API (time-zone-aware dates done right) is arriving in JavaScript engines; until it's everywhere, these rules are how you stay correct with `Date`.

## Numbers

All JavaScript numbers are 64-bit floating point (IEEE 754):

```js
0.1 + 0.2              // 0.30000000000000004
0.1 + 0.2 === 0.3      // false
Number.MAX_SAFE_INTEGER // 9007199254740991 (2^53 - 1)
2 ** 53 + 1            // 9007199254740992: integers beyond 2^53 lose precision
```

Rules that follow:

- Never compare computed decimals with `===`; compare `Math.abs(a - b) < 1e-9`, or work in integers (points, milliseconds).
- `Number.isFinite(x)` rejects `NaN` and `Infinity`; use it on anything parsed. `session.ts` L151 does, on `issued_at`. The global `isFinite("12")` coerces strings and is a trap.
- `NaN !== NaN`. Test with `Number.isNaN`.
- Large ids (64-bit database `bigint`s) must stay strings in JavaScript, or use `BigInt`.

**Bitwise operators** convert to 32-bit integers. You've seen them twice: `difference |= a[i] ^ b[i]` in the constant-time compare ([server-auth.ts L12](../../supabase/functions/_shared/server-auth.ts#L12)), and the seeded generator `Rng` uses `>>> 0` (convert to unsigned 32-bit) and `Math.imul` (32-bit multiply) to get identical random sequences on every machine, which makes randomized tests reproducible.

## Exercises

**1.5.1** Write regexes for: (a) a verse key like `2:255` (chapter 1-114 isn't required, just 1-3 digits, colon, 1-3 digits); (b) a `/quran/surah/<n>` path that captures `n`; (c) a string containing no `<` or `>`. Test each with `.test()` on at least three passing and three failing inputs. Use `.match()` to read the captured group in (b).

**1.5.2** In `node`, test the Roman numeral regex from `FlashcardReview.tsx` on `"form III of the verb"`, `"<b>IV</b> to know"` and `"VIII "`. Then reorder the alternatives to `(V|II|III|...)` and test again. Was the claim in this lesson about order right? Explain using the lookahead.

**1.5.3** Predict, then run:

```js
const counter = { n: 0, inc() { this.n++; return this.n; } };
const inc = counter.inc;
console.log(counter.inc());
try { console.log(inc()); } catch (e) { console.log(e.constructor.name); }
const arrow = { n: 0, inc: () => { return this; } };
console.log(arrow.inc());
```

Explain each line. (Run it as an `.mjs` file; modules are in strict mode.)

**1.5.4** Create `class AppError extends Error {}` and `class NotFound extends AppError {}`. Check `instanceof` for all three classes against a `new NotFound()`. Then print `Object.getPrototypeOf(Object.getPrototypeOf(new NotFound())) === AppError.prototype`. Draw the chain.

**1.5.5** Read [`src/lib/supabase/paging.ts`](../../src/lib/supabase/paging.ts). Rewrite `fetchAllPages` as an async generator `async function* pages(...)` that yields each page, and show how a caller would collect all rows with `for await`. What does the generator version let a caller do that the original doesn't?

**1.5.6** Predict the output order, then run it:

```js
setTimeout(() => console.log(1));
Promise.resolve().then(() => { console.log(2); setTimeout(() => console.log(3)); });
queueMicrotask(() => { console.log(4); Promise.resolve().then(() => console.log(5)); });
console.log(6);
```

**1.5.7** Using `getDayStart` logic, in a playground file: with `TZ=America/Toronto`, compute the study day for `2026-03-08T02:30` and `2026-03-08T04:30` (the morning clocks spring forward). Then replace `setDate(getDate() - 1)` with subtracting `86400000` and find a timestamp where the two disagree.

**1.5.8** Why does `api-validation.ts` reject `"1e3"` with a regex instead of checking `Number.isInteger(Number(value))`? List three strings where the two approaches disagree.

---

Next: [Checkpoint](checkpoint.md)
