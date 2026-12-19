# 2.2 Unions, narrowing and type guards

This lesson covers the TypeScript features that matter most in Quran Arena. They're how the code models "a thing that can be one of several shapes", and how it handles untrusted data safely.

## Concept: union types

`A | B` means "either an A or a B".

```ts
let id: number | string;
id = 5;        // ok
id = "abc";    // ok
id = true;     // error
```

Unions of **literal types** describe a fixed set of allowed values. This is the main way the repo models "modes", "phases" and "kinds":

```ts
// from src/lib/types/game.ts#L1
export type QuestionType = "next-ayah-mc" | "word-meaning-mc" | "blank-word-mc" | "trivia";

// from src/lib/game/state-machine.ts#L1-L5
export type GamePhase = "lobby" | "round_active" | "round_result" | "game_over";
```

Now `const phase: GamePhase = "lobyy"` is a compile error, and VS Code autocompletes the four valid values. Compared to plain strings, a typo can no longer slip through.

`T | null` is the most common union of all: "a value, or nothing yet". See `winner_id: string | null` and `current_round: RoundData | null` in [`src/lib/game/state-machine.ts#L38-L45`](../../src/lib/game/state-machine.ts#L38-L45).

## Concept: narrowing

With a union, TypeScript only lets you do what's valid for **every** member:

```ts
function show(id: number | string) {
  id.toUpperCase();
  // ~~~~~~~~~~~ Property 'toUpperCase' does not exist on type 'number'.
}
```

You **narrow** the type with an ordinary JavaScript check. Inside the branch, TypeScript knows which member you have:

```ts
function show(id: number | string) {
  if (typeof id === "string") {
    return id.toUpperCase();   // id: string here
  }
  return id.toFixed(0);        // id: number here (string was ruled out)
}
```

TypeScript understands all of these as narrowing checks:

| Check | Narrows |
|---|---|
| `typeof x === "string"` | primitives |
| `x === null`, `x !== undefined`, `if (x)` | removes `null`/`undefined` |
| `x instanceof QuranApiError` | class instances |
| `"status" in x` | objects that have that key |
| `Array.isArray(x)` | arrays |
| `x.type === "round:start"` | discriminated unions (below) |

### In Quran Arena

[`src/lib/api/chapters.ts#L8-L24`](../../src/lib/api/chapters.ts#L8-L24), `isQuranApiNotFound`, receives an `error: unknown` and has to find out, carefully, whether it's a 404:

```ts
const status =
  typeof error === "object" && error !== null && "status" in error
    ? Number(error.status)
    : null;
```

Each `&&` narrows a bit more: it's an object, it's not `null` (remember `typeof null === "object"`), and it has a `status` key. Only then may the code read `error.status`. Try deleting `"status" in error &&` in your head: TypeScript would refuse to compile `error.status`.

## Concept: discriminated unions

A **discriminated union** is a union of object types that all share one literal-typed field (the *discriminant*, usually `type` or `kind`). Checking that field narrows to the matching member.

[`src/lib/game/state-machine.ts#L57-L62`](../../src/lib/game/state-machine.ts#L57-L62):

```ts
export type GameEvent =
  | { type: "round:start"; payload: RoundData }
  | { type: "answer:result"; payload: PlayerAnswer }
  | { type: "buzzer:winner"; payload: { player_id: string; display_name: string } }
  | { type: "round:end"; payload: RoundResult }
  | { type: "game:end"; payload: { scores: Record<string, number>; winner_id: string | null } };
```

Each event has a different `payload` shape. In the reducer's `switch (event.type)`, TypeScript narrows `event` in each `case`:

```ts
switch (event.type) {
  case "round:start":
    // event.payload is RoundData here
    return { ...state, phase: "round_active", current_round: event.payload, round_result: null };
  case "answer:result":
    // event.payload is PlayerAnswer here, so .player_id and .points_awarded exist
  // ...
}
```

If you wrote `event.payload.player_id` inside `case "round:start"`, it would be a compile error, because `RoundData` has no `player_id`. The union makes impossible states unrepresentable.

A smaller example, [`src/lib/settle.ts#L1`](../../src/lib/settle.ts#L1):

```ts
export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
```

`ok` is the discriminant. After `if (result.ok)`, you can read `result.value`; in the `else`, only `result.error`. You can't accidentally read a value from a failed result.

### Exhaustiveness checks

A common trick (not yet used in this repo) makes the compiler tell you when you forgot a case:

```ts
default: {
  const unreachable: never = event;   // error if any event type wasn't handled above
  return state;
}
```

If someone adds a sixth event type and forgets the reducer, this line fails to compile. Exercise 2.2.3 has you try it.

## Concept: type guards (`value is Type`)

You can write your own narrowing function. Its return type is `value is SomeType`: "if I return `true`, treat `value` as `SomeType`".

```ts
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function handle(body: unknown) {
  if (isRecord(body)) {
    body.chapterId;   // allowed: body is Record<string, unknown> here
  }
}
```

### In Quran Arena: validating untrusted input

Remember: **types are erased at runtime.** When a browser sends JSON to an API route, nothing guarantees it matches any interface. A malicious user can send anything. So every route that accepts input must check it at runtime, and type guards are how those runtime checks also inform the type checker.

[`src/lib/api-validation.ts`](../../src/lib/api-validation.ts) is the repo's toolkit for this. Read the whole file (about 100 lines). Key pieces:

```ts
// L5-L7
function isRecord(value: unknown): value is Record<string, unknown> { ... }

// L17-L19: a whole number in a range
export function isIntegerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

// L100-L102: a valid bookmark
export function isBookmarkInput(value: unknown): value is { chapterId: number; verseNumber: number } {
  return isRecord(value) && isIntegerIn(value.chapterId, 1, 114) && isIntegerIn(value.verseNumber, 1, 286);
}
```

Note how they build on each other, and how the domain knowledge is encoded: 114 surahs, and no surah has more than 286 ayahs.

They're used like this, in [`src/app/api/flashcards/reviews/route.ts#L80-L90`](../../src/app/api/flashcards/reviews/route.ts#L80-L90):

```ts
const body = (await request.json().catch(() => null)) as ReviewBody | ReviewBody[] | null;
if (!body) {
  return NextResponse.json({ error: "Invalid body." }, { status: 400 });
}
if (!Array.isArray(body) && !isStorableReviewBody(body)) {
  return NextResponse.json({ error: "Invalid review." }, { status: 400 });
}
const sent: unknown[] = Array.isArray(body) ? body : [body];
const logs = sent.filter(isStorableReviewBody) as ReviewBody[];
```

The comment at the top of `api-validation.ts` explains the motivation: without these checks, a malformed request would get past the route and fail inside the database with a 500 error, instead of a clear 400 ("your request was wrong").

```mermaid
flowchart LR
    Req["Request body<br/>(unknown JSON)"] --> G{"Type guard<br/>isStorableReviewBody"}
    G -->|false| E["400 Invalid review"]
    G -->|true| T["Now typed as a review"] --> DB["Insert into database"]
```

## Concept: type assertions (`as`) and why they're risky

`value as Type` tells TypeScript "trust me, it's this type". It doesn't check or convert anything. If you're wrong, the type checker is now lying to you.

```ts
// from src/lib/game/question-generator.ts#L96
return await res.json() as QuranVersesResponse;
```

`res.json()` returns `Promise<any>`, and the code asserts it's a `QuranVersesResponse`. This is a reasonable trade-off for a trusted API (the Quran API is not going to attack you), but if its format changed, the error would show up somewhere later and far away, not here.

The same request body line above uses `as ReviewBody | ReviewBody[] | null`, and then **immediately** validates with type guards. That's the safe pattern: assert loosely, then check.

Rule of thumb: an `as` on data from outside your program (requests, APIs, `localStorage`, the database) should be followed by a runtime check, unless you trust the source.

### The non-null assertion `!`

`value!` means "this isn't `null` or `undefined`, trust me". [`src/lib/hooks/useRoom.ts#L14`](../../src/lib/hooks/useRoom.ts#L14) writes `encodeURIComponent(roomId!)`. TypeScript can't tell that the earlier `if (!roomId) return;` still applies inside the nested `poll` function, so the `!` overrides it. Use it sparingly and only when you can point at the check that makes it true.

## Concept: `as const`

`as const` makes a value as narrow and read-only as possible:

```ts
const a = ["IN_BANK", "KNOWN_NOT_IN_BANK"];            // string[]
const b = ["IN_BANK", "KNOWN_NOT_IN_BANK"] as const;   // readonly ["IN_BANK", "KNOWN_NOT_IN_BANK"]
type Status = (typeof b)[number];                       // "IN_BANK" | "KNOWN_NOT_IN_BANK"
```

[`src/lib/api-validation.ts#L63`](../../src/lib/api-validation.ts#L63) defines `CARD_STATUSES` this way, with a comment noting it mirrors the database's check constraint in migration 002. One list serves both the runtime check and the type.

## Exercises

**2.2.1** In a playground `.ts` file, define `type CoverageDimension = "juz" | "surah" | "page"` and write `function rangeFor(d: CoverageDimension): number` using a `switch`. Then try calling it with `"ayah"`. Compare yours to [`getCoverageRange` in `src/lib/progress/utils.ts#L72-L76`](../../src/lib/progress/utils.ts#L72-L76).

**2.2.2** Write a type guard `isVerseKey(value: unknown): value is string` that returns true only for strings like `"2:255"` where the surah is 1 to 114 and the ayah is 1 to 286. Use `isIntegerIn` as a model. Test it with `"2:255"`, `"115:1"`, `"2:0"`, `"abc"`, `42`.

**2.2.3** Copy `GameEvent` and `reduceGameState` into a playground file. Add the exhaustiveness check from this lesson in the `default` case. Then add a sixth event type, `{ type: "player:left"; payload: { player_id: string } }`, to the union and look at the error. Fix it by handling the new case (remove the player's score).

**2.2.4** Read [`src/lib/api-validation.ts#L65-L77`](../../src/lib/api-validation.ts#L65-L77), `isStorableCardBody`. List every condition a flashcard must meet to be stored. For each, say what would go wrong in the database if a client sent a card that broke it.

**2.2.5** Find two more uses of `as` on external data (try `grep -rn "as Promise<\|json() as" src`). For each, decide: is there a runtime check right after it? Is the source trusted?

---

Next: [2.3 Generics and utility types](03-generics-and-utility-types.md)
