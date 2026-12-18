# 1.2 Objects and arrays

Almost all data in Quran Arena is an object or an array: a verse, a list of verses, a game state, a player, an API response. This lesson covers how modern JavaScript reads, builds and transforms them.

## Concept: objects

An object is a set of `key: value` pairs.

```js
const verse = {
  verse_key: "2:255",
  page_number: 42,
  juz_number: 3,
  words: ["ٱللَّهُ", "لَآ", "إِلَٰهَ"],
};

verse.page_number        // 42  (dot access)
verse["juz_number"]      // 3   (bracket access, same thing)
const field = "verse_key";
verse[field]             // "2:255" (bracket access with a variable)
verse.audio              // undefined (missing keys are undefined, not an error)
```

**Shorthand properties**: if a variable has the same name as the key, write it once.

```js
const id = 1, label = "Juz 1";
const bucket = { id, label };     // same as { id: id, label: label }
```

**Computed keys**: put an expression in `[ ]` to use it as the key.

```js
const playerId = "abc";
const scores = { [playerId]: 10 };   // { abc: 10 }
```

### In Quran Arena

[`src/lib/progress/utils.ts#L128-L137`](../../src/lib/progress/utils.ts#L128-L137) builds a result object using shorthand (`dimension, id, attempts, averageScore`...) mixed with normal `key: value` pairs.

## Concept: arrays

```js
const juz = [1, 2, 3];
juz.length        // 3
juz[0]            // 1 (zero-based)
juz.at(-1)        // 3 (negative index counts from the end)
juz.push(4);      // adds to the end (changes the array)
juz.includes(2)   // true
```

## Concept: destructuring

Destructuring pulls values out of an object or array into variables in one step.

```js
// Object destructuring: by key name
const { verse_key, page_number } = verse;

// Rename while destructuring, and give a default
const { juz_number: juz, sajdah = null } = verse;

// Array destructuring: by position
const [first, second] = ["a", "b", "c"];   // first = "a", second = "b"

// Skip items; or collect the rest
const [, , third] = ["a", "b", "c"];       // "c"
const [head, ...tail] = [1, 2, 3];         // head = 1, tail = [2, 3]
```

It also works on **function parameters**, which is how React components receive their inputs (Module 03):

```js
function SurahCard({ name, versesCount }) { /* ... */ }
SurahCard({ name: "Al-Fatihah", versesCount: 7 });
```

### In Quran Arena

[`src/lib/quran/client.ts#L51`](../../src/lib/quran/client.ts#L51) takes just one field out of a config object:

```js
const { apiBaseUrl } = getQuranFoundationConfig();
```

[`src/app/quran/surah/[id]/page.tsx#L14-L15`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L14-L15) destructures URL parameters, with a default value for `mode`:

```js
const { id } = await params;
const { mode = "ayah", translations, ayah } = await searchParams;
```

And [line 19](../../src/app/quran/surah/%5Bid%5D/page.tsx#L19) does both kinds at once: an array of two results, each of which is an object:

```js
const [{ chapter }, { verses }] = await Promise.all([ /* two requests */ ]);
```

[`src/lib/game/question-generator.ts#L180-L187`](../../src/lib/game/question-generator.ts#L180-L187) swaps two array items with array destructuring, the standard trick in a shuffle:

```js
[a[i], a[j]] = [a[j], a[i]];
```

## Concept: spread `...`

Spread copies the contents of an array or object into a new one.

```js
const a = [1, 2];
const b = [...a, 3];             // [1, 2, 3], and `a` is untouched

const base = { phase: "lobby", scores: {} };
const next = { ...base, phase: "round_active" };   // copy, then overwrite phase
// next = { phase: "round_active", scores: {} }, base unchanged
```

Order matters: later keys win. `{ ...base, phase: "x" }` overwrites `phase`; `{ phase: "x", ...base }` would be overwritten *by* `base`.

Spread is a **shallow** copy. Nested objects are shared, not copied:

```js
const copy = { ...base };
copy.scores.p1 = 5;    // also changes base.scores! Same inner object.
```

### Immutable updates

React (Module 03) needs you to **never change state in place**. Instead you create a new object with the change applied. Spread is how. This is the most important use of spread in the repo.

[`src/lib/game/state-machine.ts#L64-L102`](../../src/lib/game/state-machine.ts#L64-L102) is a *reducer*: a function that takes the current game state plus an event and returns the next state. Look at the `"answer:result"` case:

```js
// from src/lib/game/state-machine.ts#L73-L82
case "answer:result":
  return {
    ...state,                                    // copy every field of the old state
    scores: {
      ...state.scores,                           // copy every existing score
      [event.payload.player_id]:                 // computed key: this player's id
        (state.scores[event.payload.player_id] ?? 0) +   // old score, or 0
        event.payload.points_awarded,            // plus the new points
    },
  };
```

Every feature from this lesson so far, in eight lines. Make sure you can read it before moving on.

## Concept: array methods

Instead of writing `for` loops, modern code chains array methods. Each takes a function (lesson 1.1: functions are values) and calls it once per item.

| Method | Returns | Use it to |
|---|---|---|
| `arr.map(fn)` | new array, same length | transform each item |
| `arr.filter(fn)` | new array, same or shorter | keep items where `fn` returns truthy |
| `arr.find(fn)` | first matching item, or `undefined` | look something up |
| `arr.some(fn)` / `arr.every(fn)` | boolean | "is there any?" / "are they all?" |
| `arr.reduce(fn, start)` | anything | combine all items into one value |
| `arr.forEach(fn)` | nothing | do something for each (side effects) |
| `arr.flatMap(fn)` | new array | map, then flatten one level |
| `arr.slice(a, b)` | new array | copy a range (doesn't change `arr`) |
| `arr.sort(fn)` | the same array, sorted | ⚠ sorts **in place** |

```js
const events = [
  { mode: "trivia", success: true,  score: 10 },
  { mode: "trivia", success: false, score: 0 },
  { mode: "word-meaning", success: true, score: 8 },
];

events.filter((e) => e.success).length          // 2
events.map((e) => e.score)                      // [10, 0, 8]
events.reduce((sum, e) => sum + e.score, 0)     // 18
events.some((e) => e.mode === "trivia")         // true
events.find((e) => e.score > 5)                 // the first event
```

`reduce` deserves a closer look. `(sum, e) => sum + e.score` is called with the running total and the next item; `0` is the starting total. Step by step: `0 + 10 = 10`, `10 + 0 = 10`, `10 + 8 = 18`.

`sort` takes a *comparator* `(a, b) => number`: negative means `a` first, positive means `b` first. `(a, b) => a - b` sorts numbers ascending. **Without a comparator, `sort` compares as strings**, so `[10, 9, 1].sort()` gives `[1, 10, 9]`. Always pass one for numbers.

### In Quran Arena

[`src/lib/progress/utils.ts#L100-L140`](../../src/lib/progress/utils.ts#L100-L140), `buildCoverageBuckets`, powers the Progress page's "which juz/surahs have I practised?" view. It uses almost every method above:

- [L106-L112](../../src/lib/progress/utils.ts#L106-L112): a `for...of` loop groups events into a `Map` by juz/surah/page.
- [L114-L115](../../src/lib/progress/utils.ts#L114-L115): `Array.from(grouped.entries()).map(([id, bucketEvents]) => ...)` turns the map into an array, destructuring each `[key, value]` pair.
- [L117](../../src/lib/progress/utils.ts#L117): `filter(...).length` counts successes.
- [L120](../../src/lib/progress/utils.ts#L120): `reduce` sums scores.
- [L122-L125](../../src/lib/progress/utils.ts#L122-L125): `map` + `sort` + `[0]` finds the latest timestamp, with `?? null` for "no events".
- [L139](../../src/lib/progress/utils.ts#L139): sorts the buckets by id.

[`src/lib/game/question-generator.ts#L189`](../../src/lib/game/question-generator.ts#L189) builds `[1, 2, ..., 114]`:

```js
const ALL_SURAHS = Array.from({ length: 114 }, (_, i) => i + 1);
```

`Array.from({ length: n }, fn)` makes an array of `n` items by calling `fn` with each index. The `_` is a name for a parameter you don't use.

[`src/app/quran/surah/[id]/page.tsx#L24-L26`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L24-L26) gets the unique Mushaf pages a surah spans:

```js
const pageNumbers = [...new Set(verses.map((v) => v.page_number))].sort((a, b) => a - b);
```

Read it inside out: map each verse to its page number, put those in a `Set` to drop duplicates, spread the set back into an array, sort ascending.

## Concept: `Map` and `Set`

A plain object works as a dictionary, but keys are always strings. `Map` allows any key type, keeps insertion order, and has a clearer API. `Set` is a collection of unique values.

```js
const names = new Map([[1, "Al-Fatihah"], [2, "Al-Baqarah"]]);
names.get(1)       // "Al-Fatihah"
names.has(3)       // false
names.set(3, "Ali 'Imran");
names.size         // 3

const seen = new Set();
seen.add("2:255"); seen.add("2:255");
seen.size          // 1
seen.has("2:255")  // true
```

`set.has(x)` is much faster than `array.includes(x)` on big collections, which is why the repo converts arrays to sets before filtering.

### In Quran Arena

- [`src/lib/progress/utils.ts#L14`](../../src/lib/progress/utils.ts#L14) builds a lookup from surah id to name, once, when the file loads: `new Map(CHAPTERS_DATA.map((chapter) => [chapter.id, chapter.name_simple]))`. Then `getCoverageLabel` uses `.get(id)`.
- [`src/lib/progress/utils.ts#L91-L98`](../../src/lib/progress/utils.ts#L91-L98) turns the selected modes into a `Set`, then filters with `.has`.
- [`src/lib/game/question-generator.ts`](../../src/lib/game/question-generator.ts) uses `Set`s named `seen` and `seenMeanings` to stop the same wrong answer showing twice in one question. Search the file for `new Set`.

## Concept: iterating objects

```js
const scores = { p1: 10, p2: 4 };
Object.keys(scores)      // ["p1", "p2"]
Object.values(scores)    // [10, 4]
Object.entries(scores)   // [["p1", 10], ["p2", 4]]
Object.fromEntries([["p1", 10]])   // { p1: 10 }   (the reverse)
```

[`src/lib/quran/client.ts#L41-L44`](../../src/lib/quran/client.ts#L41-L44) loops over query parameters with `Object.entries(params).forEach(([key, value]) => ...)`.

[`src/lib/hooks/useGame.ts#L27`](../../src/lib/hooks/useGame.ts#L27) turns a list of players into a `{ playerId: score }` object with `Object.fromEntries(data.players.map((p) => [p.player_id, p.score]))`.

## Exercises

**1.2.1** In a playground file, recreate the `events` array above, then with array methods only (no loops) compute:
- the average score of successful events,
- a `Set` of all modes,
- an object `{ trivia: 2, "word-meaning": 1 }` counting events per mode (use `reduce`).

**1.2.2** Copy `reduceGameState` from [`src/lib/game/state-machine.ts#L64-L102`](../../src/lib/game/state-machine.ts#L64-L102) and `INITIAL_GAME_STATE` from lines 47 to 54 into `misc/course-playground/reducer.mjs`, deleting the types (everything after `:` in the parameter list, and `: GameState` after the parentheses). Then:

```js
let s = INITIAL_GAME_STATE;
s = reduceGameState(s, { type: "answer:result", payload: { player_id: "a", points_awarded: 3 } });
s = reduceGameState(s, { type: "answer:result", payload: { player_id: "a", points_awarded: 2 } });
console.log(s.scores, INITIAL_GAME_STATE.scores);
```

Predict both printed values before running. Why is `INITIAL_GAME_STATE.scores` still empty?

**1.2.3** Now break the immutability on purpose in your copy: change the `"answer:result"` case to `state.scores[event.payload.player_id] = ...; return state;`. Run it again. What happens to `INITIAL_GAME_STATE`? Write down why this would be a bug if a player started a second game.

**1.2.4** Read [`src/lib/game/question-generator.ts#L176-L187`](../../src/lib/game/question-generator.ts#L176-L187) (`randInt` and `shuffle`). Answer:
- Why does `shuffle` start with `const a = [...arr]`? What would change for the caller without it?
- `randInt(0, i + 1)` can return which numbers?

**1.2.5** Explain in plain English what [`src/lib/flashcard/queue.ts`](../../src/lib/flashcard/queue.ts), `getDayStart`, does (around line 28). Why might a study app want the day to start at 4am instead of midnight? (The comment at the top of the file answers part of it.)

---

Next: [1.3 Asynchronous JavaScript](03-async.md)
