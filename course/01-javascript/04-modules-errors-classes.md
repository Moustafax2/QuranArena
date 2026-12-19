# 1.4 Modules, errors and classes

## Concept: modules

Each `.ts`/`.js` file in the repo is a **module**: its variables and functions are private to that file unless it `export`s them, and other files must `import` what they use.

```js
// math.mjs
export const PI = 3.14159;                 // named export
export function square(x) { return x * x; } // named export
export default function cube(x) { return x ** 3; }  // default export (one per file)

// main.mjs
import cube, { PI, square } from "./math.mjs";   // default first, named in { }
import { square as sq } from "./math.mjs";       // rename on import
import * as math from "./math.mjs";              // everything, as one object: math.square
```

**Named vs default.** A file can have many named exports and at most one default export. Named imports must use the exported name (or rename with `as`); a default import can be called anything. The repo mostly uses named exports, with one important exception: **Next.js requires every `page.tsx`, `layout.tsx` and similar file to `export default` its component**. Look at [`src/app/layout.tsx`](../../src/app/layout.tsx): `export default function RootLayout(...)`.

**Re-exports and barrel files.** A file can re-export other files' exports, so callers can import from one place. These are often named `index.ts` and called *barrel files*.

- [`src/lib/types/index.ts`](../../src/lib/types/index.ts) is `export * from "./chapter"; export * from "./verse"; ...` so code can write `import type { Verse, Chapter } from "@/lib/types"` instead of importing each file.
- [`src/lib/api/index.ts`](../../src/lib/api/index.ts) re-exports only *chosen* functions: `export { getChapters, getChapter } from "./chapters";`. Anything not listed (like `isQuranApiNotFound` in `chapters.ts`) stays private to the folder. That's a deliberate boundary: other code may only use what the barrel exposes.

That's the chain you followed with F12 in Exercise 0.4: page → `@/lib/api` (barrel) → `./verses` (the real function).

**Import paths.** Three kinds appear in the repo:

| Path | Means |
|---|---|
| `"./client"`, `"../types"` | relative to the current file |
| `"@/lib/types"` | from `src/`. `@/` is an alias set up in [`tsconfig.json`](../../tsconfig.json) (`"paths": { "@/*": ["./src/*"] }`). Covered in Module 02. |
| `"react"`, `"next/server"`, `"jose"` | a package from `node_modules/` |

The file extension is usually left off; the build tools find the file.

**Side-effect imports.** `import "server-only";` imports nothing by name. It runs the module for its effect. The `server-only` package makes the build fail if this file ever ends up in code sent to the browser. You'll see it at the top of every file that touches secrets, like [`src/lib/quran/client.ts#L1`](../../src/lib/quran/client.ts#L1). Module 04 explains why this matters so much.

**`import type`.** `import type { Verse } from "@/lib/types"` imports only a TypeScript type, which disappears when the code is compiled. Module 02.

### CommonJS: the older system

Before `import`/`export` existed, Node used `require` and `module.exports`. You'll still see it in [`scripts/*.cjs`](../../scripts/test-privacy.cjs):

```js
const assert = require("node:assert/strict");
module.exports = { something };
```

`.cjs` means "CommonJS file"; `.mjs` means "ES module file". In `.ts` files the build tools decide, and this repo always uses `import`/`export`. The `node:` prefix (`node:fs`, `node:assert`) marks a module built into Node itself.

## Concept: errors

`throw` stops the current function immediately and travels up through the callers until something catches it. If nothing does, the program (or request) crashes.

```js
function parseAyahNumber(text) {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > 286) {
    throw new Error(`Invalid ayah number: ${text}`);
  }
  return n;
}

try {
  parseAyahNumber("abc");
  console.log("never printed");
} catch (error) {
  console.error(error.message);   // "Invalid ayah number: abc"
} finally {
  console.log("always printed");
}
```

- `catch (error)` receives whatever was thrown. Usually an `Error` object with `.message` and `.stack` (where it happened), but JavaScript lets you throw anything, even a string. That's why the repo writes `error instanceof Error ? error.message : "..."` before reading `.message`. See [`src/app/api/multiplayer/submit-answer/route.ts`](../../src/app/api/multiplayer/submit-answer/route.ts), near the end.
- `catch { ... }` with no variable is allowed when you don't need the error.
- `finally` runs no matter how the `try` ended.

**Where to catch.** Catch an error where you can do something useful about it: retry, fall back to something else, or turn it into a clear response. Catching just to ignore it hides bugs.

### In Quran Arena

[`src/lib/api/chapters.ts#L42-L61`](../../src/lib/api/chapters.ts#L42-L61), `getChapter`, is a good example of a fallback chain:

```mermaid
flowchart TD
    A["Try Quran Foundation API<br/>apiGet('/chapters/1')"] -->|ok| R["return chapter"]
    A -->|"error, and it's a 404"| B["Try public api.quran.com"]
    A -->|"any other error"| T["throw: caller handles it"]
    B -->|ok| R
    B -->|error| C["Fetch the full chapter list<br/>and find id in it"]
    C -->|found| R
    C -->|"not found"| T
```

Notice the empty `catch { }` around the second attempt: that one is ignored *on purpose*, with a comment saying why, because there's a third option to try.

[`src/lib/progress/utils.ts#L43-L53`](../../src/lib/progress/utils.ts#L43-L53) wraps `JSON.parse` in `try`/`catch`, because old data in the database may store options as plain strings that aren't JSON. On failure it treats the string itself as the verse key.

## Concept: JSON

JSON is the text format for sending data between the browser, the server and APIs. It looks like JavaScript objects, but keys must be in double quotes and it only supports strings, numbers, booleans, `null`, arrays and objects (no functions, no `undefined`, no `Date`s).

```js
const text = JSON.stringify({ game_id: "g1", round: 2 });  // '{"game_id":"g1","round":2}'
const back = JSON.parse(text);                              // an object again
JSON.parse("not json");                                      // throws SyntaxError
```

- [`src/lib/multiplayer/server.ts#L42`](../../src/lib/multiplayer/server.ts#L42) sends a request body with `JSON.stringify(body)`.
- [`src/lib/multiplayer/server.ts#L48-L52`](../../src/lib/multiplayer/server.ts#L48-L52) reads the reply as text first, then tries `JSON.parse` inside `try`/`catch`, because an error reply from the server might not be JSON.
- `response.json()` (lesson 1.3) is `JSON.parse` on the response body.

**Dates in JSON** become strings like `"2026-12-18T20:56:05.000Z"` (ISO 8601 format). That's why the database types in this repo have dates as `string`, and code calls `new Date(event.timestamp)` to get a real date back.

## Concept: classes

A class is a template for creating objects that share structure and behaviour.

```js
class Room {
  constructor(code, maxPlayers = 8) {   // runs on `new Room(...)`
    this.code = code;                   // `this` is the new object
    this.players = [];
    this.maxPlayers = maxPlayers;
  }
  join(name) {                          // a method
    if (this.players.length >= this.maxPlayers) throw new Error("Room is full");
    this.players.push(name);
  }
}

const room = new Room("ABCD", 2);
room.join("Moustafa");
room instanceof Room   // true
```

`class B extends A` makes `B` a specialised `A`. Its constructor must call `super(...)` (A's constructor) before using `this`.

### In Quran Arena

The repo uses classes almost only for one thing: **custom error types**. A custom error lets calling code tell different failures apart with `instanceof`.

[`src/lib/public-error.ts`](../../src/lib/public-error.ts):

```js
export class PublicError extends Error {
  constructor(message, status = null, code = null) {
    super(message);              // Error's constructor sets .message
    this.name = "PublicError";
    this.status = status;
    this.code = code;
  }
}

export function clientErrorMessage(error, fallback) {
  if (error instanceof PublicError) return error.message;
  console.error(fallback, error);   // log the real error on the server
  return fallback;                  // send only the safe message to the browser
}
```

This is a **security** pattern, not just tidiness. A database or upstream error message can contain table names, internal URLs or other details an attacker could use. So API routes send the user only messages that were *written for users* (a `PublicError`), and for anything else they log the details on the server and send a generic fallback. Module 06 comes back to this.

Run this to see every custom error class in the app:

```bash
grep -rn "extends Error" src
```

[`src/lib/quran/client.ts#L24-L36`](../../src/lib/quran/client.ts#L24-L36), `QuranApiError`, carries the HTTP `status`, which is how `getChapter` above knows whether it got a 404.

## Exercises

**1.4.1** Create `misc/course-playground/lib.mjs` exporting a named function `formatVerseKey(surah, ayah)` returning `"2:255"`-style keys, plus a default export of your choice. Import and use both from another file. Then try `import { wrongName } from "./lib.mjs"` and read the error.

**1.4.2** Open [`src/lib/api/index.ts`](../../src/lib/api/index.ts). Which functions defined in `src/lib/api/verses.ts` are *not* exported by the barrel? Why might the authors have kept them private?

**1.4.3** In VS Code, right-click `PublicError` in [`src/lib/public-error.ts`](../../src/lib/public-error.ts) and choose **Find All References** (or run `grep -rn "PublicError" src`). Where is a `PublicError` actually *created* with `new`? Given your answer, what message does `clientErrorMessage` return in practice today? Note this down: it's a real observation about the codebase, and a possible small improvement for later.

**1.4.4** Write a class `ApiError extends Error` with a `status` field. Write `async function getJson(url)` that throws an `ApiError` when `response.ok` is false. Call it on `https://api.quran.com/api/v4/chapters/999` and, in the `catch`, print a different message for `status === 404` than for other errors, using `instanceof`.

**1.4.5** ⚠ Break it on purpose: in [`src/lib/api/chapters.ts`](../../src/lib/api/chapters.ts), temporarily change the URL in `getPublicChapter` to something invalid, start `npm run dev`, and open `/quran/surah/1`. Does the page still work? Using the flowchart above, explain why or why not. Revert with `git restore src/lib/api/chapters.ts`.

---

Next: [Checkpoint](checkpoint.md)
