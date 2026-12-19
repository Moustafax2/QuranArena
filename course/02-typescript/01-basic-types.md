# 2.1 Basic types, interfaces and type aliases

## Concept: annotations

Add `: Type` after a variable or parameter name. Add it after the parentheses for a function's return type.

```ts
const surahCount: number = 114;
let name: string = "Al-Fatihah";
let ready: boolean = false;

function getCoverageLabel(dimension: string, id: number): string {
  return `${dimension} ${id}`;
}

getCoverageLabel("juz", "3");
//                      ~~~ Argument of type 'string' is not assignable to parameter of type 'number'.
```

## Concept: inference

You rarely need to annotate variables. TypeScript **infers** the type from the value:

```ts
const total = 114;            // number
const labels = ["a", "b"];    // string[]
const verse = { key: "1:1", page: 1 };   // { key: string; page: number }
```

The convention in this repo, and a good one to follow: **annotate function parameters and exported things; let local variables be inferred.** Hover a variable to see what was inferred.

Return types are inferred too, but the repo usually writes them on exported functions anyway. It documents intent, and if you accidentally return the wrong thing, the error appears inside the function rather than at every caller.

## Concept: arrays, objects and optional properties

```ts
const juzList: number[] = [1, 2, 3];
const keys: Array<string> = ["1:1"];     // same as string[]

// An inline object type
function describe(verse: { verse_key: string; page_number: number }): string {
  return `${verse.verse_key} on page ${verse.page_number}`;
}
```

A `?` after a property name makes it **optional**: it may be missing, and its type includes `undefined`.

```ts
type QuestionOption = {
  text_uthmani: string;
  verse_key: string;
  meaning?: string;     // string | undefined
};
```

## Concept: `interface` and `type`

Writing the same object type everywhere gets old, so you name it. There are two ways, and for objects they're nearly interchangeable:

```ts
interface Chapter {
  id: number;
  name_simple: string;
  verses_count: number;
}

type Chapter2 = {
  id: number;
  name_simple: string;
  verses_count: number;
};
```

Differences you'll actually meet:
- `type` can name *anything*: unions (`"juz" | "surah"`), tuples, functions. `interface` only describes object shapes.
- `interface` can `extends` another interface. `type` does the same with `&` (an *intersection*).

The repo uses `interface` for most data shapes and `type` for unions. Follow the same habit.

### In Quran Arena

[`src/lib/types/`](../../src/lib/types/) holds the shapes of data that comes back from the Quran API. Open [`src/lib/types/verse.ts`](../../src/lib/types/verse.ts) and [`src/lib/types/chapter.ts`](../../src/lib/types/chapter.ts):

```ts
// from src/lib/types/verse.ts
export interface Word {
  id: number;
  position: number;
  line_number?: number;           // optional: not every request asks for it
  text_uthmani: string;
  translation: {                  // a nested object type, written inline
    text: string;
    language_name: string;
  };
}

export interface Verse {
  id: number;
  verse_key: string;
  sajdah_number: number | null;   // always present, but may be null
  page_number: number;
  juz_number: number;
  text_uthmani: string;
  words?: Word[];                 // an optional array of Word
  translations?: Translation[];
  // ...
}

export interface VersesResponse {
  verses: Verse[];
  pagination: Pagination;
}
```

Two things worth noticing:

- **`?` vs `| null`.** `words?: Word[]` means "the key might not be there". `sajdah_number: number | null` means "the key is always there, but its value might be `null`". The API sends `null` for verses with no prostration; it only sends `words` if you asked for them.
- **These types are a promise, not a check.** `VersesResponse` says what the Quran API *should* return. Nothing verifies that at runtime. If the API changed its format tomorrow, TypeScript wouldn't know. More on this in lesson 2.2.

[`src/lib/game/question-generator.ts#L7-L22`](../../src/lib/game/question-generator.ts#L7-L22) uses `extends`:

```ts
interface Verse {
  verse_key: string;
  text_uthmani: string;
  page_number: number;
  juz_number: number;
}

interface VerseWithWords extends Verse {
  words: VerseWord[];        // everything in Verse, plus this
}
```

Note this file defines its *own* small `Verse` interface rather than importing the big one from `@/lib/types`. Both are fine: an interface only needs to describe the fields this code uses.

## Concept: function types

```ts
type Comparator = (a: number, b: number) => number;

const ascending: Comparator = (a, b) => a - b;    // a and b are inferred as number

function runCase(name: string, fn: () => void): void { /* ... */ }
```

`void` means "returns nothing useful". `() => void` is "a function with no parameters that returns nothing", which is the type of the test callback in [`src/lib/progress/utils.test.ts#L11`](../../src/lib/progress/utils.test.ts#L11).

## Concept: `any`, `unknown` and `never`

- **`any`** switches the type checker off for that value. Anything goes: `x.foo.bar()` compiles even if it'll crash. Avoid it.
- **`unknown`** means "could be anything, and you must check before using it". You can't access properties on an `unknown` until you've narrowed it (lesson 2.2). It's the safe version of `any`.
- **`never`** means "this can't happen", for example the type of a function that always throws.

Run `grep -rn ": any\b\|as any" src` and you'll find **zero** results. The team kept the codebase free of `any`, which is why hover information is trustworthy everywhere. Keep it that way.

Where data really could be anything (a request body, a caught error, a parsed JSON value) the repo uses `unknown`:

```ts
// from src/lib/public-error.ts#L25
export function clientErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof PublicError) return error.message;   // narrowed: now we may read .message
  // ...
}
```

## Concept: enums and literal types

A **literal type** is a type with exactly one value: `"juz"` is a type whose only value is the string `"juz"`. On their own they're not useful; combined with unions (next lesson) they're one of TypeScript's best features.

An **enum** is a named set of constants:

```ts
// from src/lib/types/flashcard.ts
export enum Rating {
  Again = 1,
  Hard = 2,
  Good = 3,
  Easy = 4,
}

rating === Rating.Good   // instead of the "magic number" 3
```

[`src/lib/types/flashcard.ts`](../../src/lib/types/flashcard.ts) defines enums for card types, word statuses, FSRS states and ratings. Unlike most TypeScript features, enums do **not** disappear at runtime: they compile to a real JavaScript object. Many TypeScript teams prefer string-literal unions instead (lesson 2.2), and most of this repo does too; the flashcard code uses enums because it mirrors the FSRS library's numeric states.

## Concept: classes with types

```ts
// from src/lib/public-error.ts
export class PublicError extends Error {
  readonly status: number | null;     // declared field, can't be reassigned after construction
  readonly code: string | null;

  constructor(message: string, status: number | null = null, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
```

`readonly` is checked only by TypeScript. It stops you writing `err.status = 500` later.

## Exercises

**2.1.1** In `misc/course-playground/types.ts`, write an interface `Surah` with `id`, `name_simple`, `name_arabic`, `verses_count`, an optional `translated_name` (`string`), and `revelation_place` which may be `null`. Create two valid objects and one invalid one (wrong type, missing field) and read the errors in VS Code.

**2.1.2** Open [`src/lib/types/chapter.ts`](../../src/lib/types/chapter.ts). Fetch `https://api.quran.com/api/v4/chapters/1` in your browser. Compare the JSON to the `Chapter` interface. Is every field in the interface present in the JSON? Are there fields in the JSON the interface leaves out? Is that a problem? Why or why not?

**2.1.3** Hover these in VS Code and write down the type shown:
- `firstPage` and `remainingPages` in `fetchVerses`, [`src/lib/game/question-generator.ts#L119-L131`](../../src/lib/game/question-generator.ts#L119-L131)
- `pageNumbers` in [`src/app/quran/surah/[id]/page.tsx#L24`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L24)
- `grouped` in [`src/lib/progress/utils.ts#L104`](../../src/lib/progress/utils.ts#L104)

**2.1.4** ⚠ In [`src/lib/types/verse.ts`](../../src/lib/types/verse.ts), temporarily rename `page_number` to `pageNumber` in the `Verse` interface and run `npx tsc --noEmit` from the repo root (it takes a little while). How many errors? Open two of them. This is how TypeScript lets you rename things confidently in a 30,000-line project. Revert with `git restore src/lib/types/verse.ts`.

---

Next: [2.2 Unions, narrowing and type guards](02-unions-and-narrowing.md)
