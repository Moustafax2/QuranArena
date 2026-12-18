# 2.3 Generics and utility types

## Concept: generics

Some functions work the same way for any type. `shuffle` doesn't care whether it's shuffling verse keys or numbers. But you still want the result typed: shuffle a `string[]`, get a `string[]` back.

A **generic** is a type parameter, written in angle brackets, that the caller fills in:

```ts
// from src/lib/game/question-generator.ts#L180-L187
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

shuffle([1, 2, 3]);           // T is inferred as number, returns number[]
shuffle(["2:255", "1:1"]);    // T is string, returns string[]
```

Read `<T>` as "for some type T". `T` is just a conventional name; it could be `Item`.

Without generics you'd have to choose between `shuffle(arr: any[]): any[]` (loses all type information) or writing one function per type.

## Concept: generic types

Types can take parameters too. You've already used several built-in ones:

| Type | Means |
|---|---|
| `Array<T>` (same as `T[]`) | an array of T |
| `Promise<T>` | a promise that resolves to a T |
| `Map<K, V>`, `Set<T>` | a map from K to V, a set of T |

So the return type of an async function is always `Promise<Something>`:

```ts
// from src/lib/game/question-generator.ts#L119
async function fetchVerses(path: string): Promise<Verse[]> { ... }
```

and you write your own generic types like this:

```ts
// from src/lib/settle.ts#L1
export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
```

## Concept: generic functions where the caller names the type

Sometimes TypeScript can't infer `T` from the arguments, so the caller writes it explicitly. This is how the repo types JSON from APIs:

```ts
// from src/lib/api/client.ts#L5-L18 (simplified)
export async function apiGet<T>(path: string, params?: Record<string, string | number | boolean>): Promise<T> {
  return quranContentGet<T>(path, { params });
}

// from src/lib/api/chapters.ts#L27
return apiGet<ChaptersResponse>("/chapters", { language: "en" });
```

The caller says "I expect a `ChaptersResponse`". `apiGet` passes `T` down to `quranContentGet<T>`, then to `fetchWithAuth<T>`, which finally does `return response.json() as Promise<T>`. Follow that chain in [`src/lib/quran/client.ts`](../../src/lib/quran/client.ts): the generic is threaded through three functions, and the `as` at the bottom is the single place where trust is asserted (lesson 2.2).

The same pattern appears in [`src/lib/multiplayer/server.ts#L13`](../../src/lib/multiplayer/server.ts#L13), `invokeSupabaseEdgeFunction<T>`.

React's `useState` is generic too. Module 03 covers it, but you'll see it everywhere:

```ts
// from src/lib/hooks/useGame.ts#L7
const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);
```

## Concept: utility types

TypeScript ships generic types that transform other types. These five are all used in the repo:

```ts
interface Player {
  id: string;
  display_name: string;
  avatar_url: string | null;
  total_points: number;
}

Partial<Player>               // every field optional
Pick<Player, "id" | "display_name">       // only these fields
Omit<Player, "total_points">  // every field except these
Record<"juz" | "surah", number>           // { juz: number; surah: number }
Readonly<Player>              // every field readonly
```

### `Record<K, V>`: a lookup table with known keys

[`src/lib/progress/utils.ts#L25-L32`](../../src/lib/progress/utils.ts#L25-L32):

```ts
export const MODE_LABELS: Record<DashboardMode, string> = {
  "multiple-choice": "Multiple Choice",
  "word-meaning": "Word Meaning",
  // ...one entry per mode
};
```

Because the key type is the `DashboardMode` union, **forgetting a mode is a compile error**. If someone adds a seventh mode to `DashboardMode` in [`src/lib/progress/types.ts`](../../src/lib/progress/types.ts), TypeScript points at every `Record<DashboardMode, ...>` that now needs an entry. [`src/lib/ui/colors.ts`](../../src/lib/ui/colors.ts) uses the same trick for difficulty colours.

`Record<string, number>` (any string key) is the type for something like the game scores object, `{ [playerId]: points }`.

### `Partial<T>`: a patch

[`src/lib/hooks/useVerseAudioPlayer.ts#L203`](../../src/lib/hooks/useVerseAudioPlayer.ts#L203): `updateSettings(patch: Partial<VerseAudioSettings>)` lets the caller change one setting without passing all of them.

### `Pick` and `Omit`: "this type, but only some of it"

- [`src/lib/social/qf-users.ts#L22`](../../src/lib/social/qf-users.ts#L22): `getQfUserDisplayName(user: Pick<QfSocialUser, "firstName" | "lastName" | "username">)`. The function only needs three fields, and saying so means callers can pass any object that has them.
- [`src/lib/hooks/useAuth.ts#L51`](../../src/lib/hooks/useAuth.ts#L51): `useState<Omit<AuthState, "logout" | "refresh">>`. The stored state is the auth state minus its two functions, which are added separately.

## Concept: `typeof` and `ReturnType` in type positions

In a type position, `typeof someValue` gives the *type* of a value, and `ReturnType<typeof fn>` gives what a function returns.

```ts
// from src/lib/hooks/useRoom.ts#L11
let timer: ReturnType<typeof setTimeout>;
```

`setTimeout` returns a number in browsers but an object in Node. Rather than pick one, the code says "whatever `setTimeout` returns here". That's a neat way to stay correct in both environments.

## Concept: the database types

[`src/lib/supabase/types.ts`](../../src/lib/supabase/types.ts) describes every database table as TypeScript. For each table there are three shapes:

```ts
players: {
  Row:    { id: string; display_name: string; total_points: number; ... };   // what you read
  Insert: { id?: string; display_name: string; total_points?: number; ... }; // what you write (defaults are optional)
  Update: { id?: string; display_name?: string; ... };                       // a partial update
};
```

The Supabase client is generic over this `Database` type, so `supabase.from("players").select(...)` knows the columns. Module 05 covers this in depth. For now, notice why `Insert` makes `id` and `total_points` optional: the database fills in defaults (a generated id, 0 points).

## Exercises

**2.3.1** Write `function first<T>(items: T[]): T | undefined` and `function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]>`. Use `groupBy` on the `events` array from lesson 1.2, grouped by `mode`, and hover the result to see its type. Compare to the loop in [`buildCoverageBuckets`](../../src/lib/progress/utils.ts#L104-L112).

**2.3.2** Rewrite your `getJson` from exercise 1.4.4 as `async function getJson<T>(url: string): Promise<T>`, and call it as `getJson<{ chapter: { name_simple: string } }>(...)`. Then call it with a deliberately wrong type, e.g. `getJson<{ chapter: { nameSimple: string } }>`, and print `.chapter.nameSimple`. What happens at compile time? At runtime? What does this tell you about generics on external data?

**2.3.3** Given the `Player` interface above, write the type of an object that has `display_name` and `avatar_url` only, both optional. (Combine two utility types.)

**2.3.4** ⚠ In [`src/lib/progress/types.ts`](../../src/lib/progress/types.ts), temporarily add `| "tajweed"` to `DashboardMode`. Run `npx tsc --noEmit`. Which files complain? Why exactly those? Revert.

---

Next: [2.4 The TypeScript toolchain](04-toolchain.md)
