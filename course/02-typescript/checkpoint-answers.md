# Module 02 checkpoint answers

**1.** `audio?: string` means the key may be **missing** (its type is `string | undefined`), so `{}` is a valid `A`. `audio: string | null` means the key **must be present**, but its value may be `null`, so `{ audio: null }` is a valid `B` and `{}` is not. `{ audio: null }` is not a valid `A` (with strict checks on). (Lesson 2.1)

**2.** `id` might be `null`, and `null` has no `.toString()`. With `strictNullChecks` TypeScript refuses. Smallest fixes: `id?.toString()` (gives "Surah undefined" for null, so probably not what you want) or narrow first: `if (id === null) return "Unknown surah";`. (Lesson 2.2)

**3.** (a) The `as` only tells TypeScript to trust the shape. Nothing checks it at runtime, so a client could send strings, negative numbers, `chapterId: 500`, or extra fields. It should use a type guard like `isBookmarkInput` and return 400 when it fails. (b) `request.json()` throws on an invalid JSON body, which crashes into a 500. Use `.catch(() => null)` and check. (Lesson 2.2)

**4.** `RoundResult`. It's a **discriminated union**: `type` is a literal-typed field shared by every member, so checking it narrows `event` to the matching member. (Lesson 2.2)

**5.** `function last<T>(items: T[]): T | undefined` (Lesson 2.3)

**6.** It becomes a compile error at `MODE_LABELS`, pointing at the missing key. With `Record<string, string>` the code would compile and the UI would show `undefined` for the new mode's label at runtime. (Lesson 2.3)

**7.** `src/lib/api` (its `index.ts` barrel). Configured by `"paths": { "@/*": ["./src/*"] }` in `tsconfig.json`. (Lesson 2.4)

**8.** The dev server compiles files on the fly without failing on type errors; `next build` type-checks the whole project and stops on any error. Run `npx tsc --noEmit` (or `npm run build`) before pushing. (Lesson 2.4)

**9.** `any` turns checking off, so you can read `.message` or `.chapterId` on something that might not have them, and crash at runtime. `unknown` forces you to narrow first (`instanceof Error`, a type guard), so the compiler makes you handle the bad case. (Lesson 2.1)

**10.** Edge Functions run on Deno, not Node: they import packages by URL and use `Deno.env`, which Node's type checker can't resolve. They're checked and deployed separately with the Supabase CLI. (Lesson 2.4)

Score: 8 or more, move on to Module 03. Below 7, reread the lessons named next to the ones you missed.

## Advanced

**11.** `"sm" | "md" | "lg"`. It's computed from the object, so adding or removing a size updates the prop type automatically; there's no second list to forget. (Lesson 2.5)

**12.** Pairing a key with another key's value type, such as `updatePref("session_size", true)`. The generic ties `value`'s type to the specific `key` passed. (Lesson 2.5)

**13.** The variable must be declared before the `try` block to be used after it, and the function's resolved type has no exported name. Computing it from the function keeps the declaration correct if the function's return type changes. (Lesson 2.5)

**14.** The annotation checks the value and then *widens* the variable to `T`, forgetting specifics such as exact keys. `satisfies` checks the value against `T` but keeps the value's own, narrower type, so `keyof typeof x` gives the real keys and unknown keys are errors. (Lesson 2.5)
