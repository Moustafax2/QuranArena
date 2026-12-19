# 1.1 Values, variables and functions

## Concept: `const` and `let`

Forget `var`. Modern code uses two keywords:

```js
const total = 114;   // can never be reassigned
let streak = 0;      // can be reassigned
streak += 1;         // fine
total = 115;         // TypeError: Assignment to constant variable.
```

The rule the repo follows: **use `const` unless you need to reassign**. Most variables in Quran Arena are `const`. When you see `let`, it's a hint that the value changes later, so pay attention to where.

`const` means the *variable* can't point at something else. It does **not** freeze the value. A `const` array can still be pushed to:

```js
const words = [];
words.push("بسم");   // allowed: same array, new contents
words = [];          // not allowed: pointing at a different array
```

Both `const` and `let` are *block-scoped*: they only exist inside the nearest `{ }`.

### In Quran Arena

[`src/lib/progress/utils.ts#L196-L224`](../../src/lib/progress/utils.ts#L196-L224), `calculateDayStreak`, counts how many days in a row a user practised. Notice which variables are `const` (`today`, `days`) and which are `let` (`cursor`, `streak`). The `let` ones are exactly the ones that change inside the `while` loop.

## Concept: primitive types

JavaScript values are either *primitives* or *objects*. The primitives:

| Type | Examples | Notes |
|---|---|---|
| `number` | `114`, `0.5`, `86_400_000` | One number type for integers and decimals. `_` is just a visual separator. |
| `string` | `"2:255"`, `'Juz 1'`, `` `Surah ${id}` `` | Three kinds of quotes; backticks are special (below). |
| `boolean` | `true`, `false` | |
| `null` | `null` | "Deliberately empty." |
| `undefined` | `undefined` | "Never set." A missing object property or argument is `undefined`. |

Check a value's type with `typeof`: `typeof "abc"` is `"string"`. (Quirk: `typeof null` is `"object"`. This is a historical bug kept for compatibility, and you'll see code work around it.)

## Concept: template literals

Backtick strings can embed expressions with `${ }`:

```js
const id = 2;
const label = `Surah ${id}`;               // "Surah 2"
const url = `/api/quran/${id}?page=${1 + 1}`;
```

### In Quran Arena

[`src/lib/progress/utils.ts#L66-L70`](../../src/lib/progress/utils.ts#L66-L70):

```js
// from src/lib/progress/utils.ts (types removed)
export function getCoverageLabel(dimension, id) {
  if (dimension === "juz") return `Juz ${id}`;
  if (dimension === "page") return `Page ${id}`;
  return SURAH_NAME_BY_ID.get(id) ?? `Surah ${id}`;
}
```

Also notice `===`. **Always use `===` and `!==`**, never `==`. The double-equals version converts types first (`"1" == 1` is `true`), which causes bugs.

## Concept: truthy and falsy

In an `if`, any value is converted to `true` or `false`. These are **falsy**: `false`, `0`, `""` (empty string), `null`, `undefined`, `NaN`. **Everything else is truthy**, including `"0"`, `[]` and `{}`.

```js
if (!roomId) return;   // stops if roomId is null, undefined or ""
```

This shortcut is used constantly. See the first line of the effect in [`src/lib/hooks/useRoom.ts#L9`](../../src/lib/hooks/useRoom.ts#L9).

`!!value` converts any value to its boolean. `Boolean(value)` does the same thing more readably; [`useRoom.ts#L24`](../../src/lib/hooks/useRoom.ts#L24) uses it.

## Concept: `??`, `||` and `?.`

These three operators are everywhere in this repo. Learn them cold.

**`a ?? b` (nullish coalescing)**: gives `a`, unless `a` is `null` or `undefined`, in which case it gives `b`.

```js
const total = response.pagination ?? 1;
```

**`a || b` (logical OR)**: gives `a` if it's truthy, otherwise `b`. The difference from `??` matters with `0` and `""`:

```js
0 ?? 10   // 0   (0 is not null/undefined)
0 || 10   // 10  (0 is falsy)
"" ?? "x" // ""
"" || "x" // "x"
```

Use `??` when `0` or `""` are valid values. A score of `0` is a real score!

**`a?.b` (optional chaining)**: reads `a.b`, but if `a` is `null` or `undefined` it returns `undefined` instead of crashing.

```js
const user = null;
user.name     // TypeError: Cannot read properties of null
user?.name    // undefined
user?.profile?.avatar   // chains safely
```

They combine naturally:

```js
// from src/lib/game/question-generator.ts#L121
const totalPages = firstPage.pagination?.total_pages ?? 1;
```

Read it as: "if there is a pagination object, take its `total_pages`; if anything along the way is missing, use 1."

### In Quran Arena

[`src/lib/progress/utils.ts#L109`](../../src/lib/progress/utils.ts#L109):

```js
const bucket = grouped.get(key) ?? [];
```

"Get the existing list for this key, or start a new empty one." This idiom, `map.get(key) ?? defaultValue`, shows up all over the codebase.

[`src/proxy.ts#L18`](../../src/proxy.ts#L18):

```js
const consentCookie = request.cookies.get(CONSENT_COOKIE)?.value ?? "";
```

"Get the consent cookie. If there isn't one, `?.` stops and gives `undefined`, and `??` turns that into an empty string."

## Concept: the ternary operator

`condition ? valueIfTrue : valueIfFalse` is an `if`/`else` that produces a value.

```js
const label = count === 1 ? "1 ayah" : `${count} ayahs`;
```

They can chain, which reads like `if / else if / else`:

```js
// from src/lib/progress/utils.ts#L84-L88
return dimension === "juz"
  ? event.juzNumber
  : dimension === "surah"
  ? event.surahId
  : event.pageNumber;
```

## Concept: functions, three ways

```js
// 1. Function declaration
function add(a, b) {
  return a + b;
}

// 2. Arrow function with a body
const add2 = (a, b) => {
  return a + b;
};

// 3. Arrow function with an implicit return (no braces = returns the expression)
const add3 = (a, b) => a + b;

// One parameter: parentheses optional. Returning an object: wrap it in ( )
const double = x => x * 2;
const toPair = (k, v) => ({ key: k, value: v });
```

The repo uses **declarations** for named, top-level functions (`export function getCoverageLabel(...)`) and **arrows** for short functions passed to other functions (`events.filter((event) => event.success)`). There are differences in how `this` works between the two, but this codebase barely uses `this`, so you can ignore it for now.

**Default parameters** give a value when the argument is missing:

```js
function greet(name = "guest") { return `Salam, ${name}`; }
greet();         // "Salam, guest"
```

See [`src/lib/public-error.ts#L36`](../../src/lib/public-error.ts#L36): `fallback = 500`.

## Concept: functions are values

A function can be stored in a variable, passed as an argument, and returned from another function. Functions that take or return functions are called **higher-order functions**. This is the single most important idea for reading React code.

```js
function runTwice(fn) {
  fn();
  fn();
}
runTwice(() => console.log("hi"));
```

### In Quran Arena

[`src/lib/settle.ts#L13-L19`](../../src/lib/settle.ts#L13-L19) takes a function called `work`, runs it, and reports whether it worked:

```js
// from src/lib/settle.ts (types removed)
export async function settle(work) {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return { ok: false, error };
  }
}
```

You don't need `async`/`await` yet (lesson 3). Just notice that `work` is a function passed in by the caller, and `settle` decides when to call it.

The test runner does the same thing: [`src/lib/progress/utils.test.ts#L11-L14`](../../src/lib/progress/utils.test.ts#L11-L14) has `runCase(name, fn)`, which calls `fn()` and prints `ok - name` if it didn't throw.

## Concept: closures

A function remembers the variables that existed where it was *created*, even after that outer code has finished. That memory is called a **closure**.

```js
function makeCounter() {
  let count = 0;
  return () => {
    count += 1;
    return count;
  };
}
const next = makeCounter();
next(); // 1
next(); // 2   (count lives on inside the closure)
```

### In Quran Arena

[`src/lib/hooks/useRoom.ts#L8-L23`](../../src/lib/hooks/useRoom.ts#L8-L23) is how the multiplayer lobby refreshes the player list every 2 seconds. Simplified:

```js
let cancelled = false;
let timer;
async function poll() {
  // ... fetch the room state ...
  if (!cancelled) setPlayers(data.players);
  if (!cancelled) timer = setTimeout(poll, 2000);   // call myself again in 2s
}
poll();
return () => { cancelled = true; clearTimeout(timer); };
```

`poll` and the arrow function at the end both *close over* the same `cancelled` and `timer` variables. When the arrow function runs (when you leave the page), it flips `cancelled` to `true`, and the next time `poll` wakes up it sees that and stops. Without closures this pattern would be impossible. You'll meet it again in Module 03 as the `useEffect` cleanup function.

## Exercises

**1.1.1** In `misc/course-playground/values.mjs`, predict, then run and check, the output of:

```js
console.log(0 ?? 5, 0 || 5, null ?? 5, undefined || "x", "" ?? "y");
const verse = { key: "1:1", words: null };
console.log(verse.words?.length, verse.words?.length ?? 0, verse.audio?.url);
console.log(Boolean([]), Boolean(""), Boolean("0"));
```

**1.1.2** Read `calculateDayStreak` in [`src/lib/progress/utils.ts#L196-L224`](../../src/lib/progress/utils.ts#L196-L224). Without running it, answer:
- What is `86_400_000`? (Hint: how many milliseconds in a day?)
- If the user practised yesterday and the day before, but not today, what does it return? Which lines make that work?
- Why do both `today` and each event date get `setHours(0, 0, 0, 0)`?

**1.1.3** Write `makeCounter` from the closure example yourself, then make two counters and show that they count independently. Explain why in one sentence.

**1.1.4** Rewrite this using `?.` and `??` in a single line:

```js
let name;
if (player && player.profile && player.profile.displayName) {
  name = player.profile.displayName;
} else {
  name = "Guest";
}
```

(Careful: is the result identical when `displayName` is `""`? Which operator would you pick, and why?)

---

Next: [1.2 Objects and arrays](02-objects-and-arrays.md)
