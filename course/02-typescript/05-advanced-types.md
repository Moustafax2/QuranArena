# 2.5 Advanced types: computing types from other types

Lessons 2.1 to 2.4 cover the types you need to read the repo. This lesson is about the **type-level language** underneath: `keyof`, indexed access, mapped types, conditional types with `infer`, template literal types, `satisfies` and branded types. These are what library authors use (supabase-js is built from them), and they're what lets you write code where a typo in a table name, a column or an error code is a compile error instead of a production bug.

Every snippet in this lesson was type-checked with `tsc --strict`. Paste them into `misc/course-playground/types.ts` and hover things in VS Code; hovering is how you "run" type-level code. `npx tsc --noEmit --strict misc/course-playground/types.ts` checks the file.

A useful trick throughout: `// @ts-expect-error` on the line above code that **should** fail. If it doesn't fail, `tsc` complains. It turns "this should be an error" into a test.

## `keyof`, `typeof` and indexed access

Three operators, used together constantly:

- `typeof value` (in a type position) gives the type of a runtime value.
- `keyof Type` gives the union of its keys.
- `Type["key"]` gives the type of one property (**indexed access**).

[`src/components/ui/Spinner.tsx` L3-L13](../../src/components/ui/Spinner.tsx#L3-L13):

```ts
const SIZE_CLASSES = { sm: "h-4 w-4", md: "h-5 w-5", lg: "h-8 w-8" } as const;

export function Spinner({ size = "md" }: { size?: keyof typeof SIZE_CLASSES }) { ... SIZE_CLASSES[size] ... }
```

`typeof SIZE_CLASSES` is the object's type; `keyof` of that is `"sm" | "md" | "lg"`. The prop type is **derived from the data**, so adding `xl` to the object automatically allows `size="xl"`, and there's no list to keep in sync. `(typeof SIZE_CLASSES)[keyof typeof SIZE_CLASSES]` would give the union of the class strings (thanks to `as const`, the literal strings, not `string`).

Indexed access chains, which is how the repo names database rows. [session.ts L205](../../src/lib/qf-user/session.ts#L205):

```ts
export type SessionPlayer = Database["public"]["Tables"]["players"]["Row"];
```

Read it like a path into the big `Database` interface in [`src/lib/supabase/types.ts`](../../src/lib/supabase/types.ts). `SessionPlayer["total_points"]` would be `number`. If someone adds a column to `players` in `types.ts`, every alias like this picks it up.

`T[number]` is indexed access with a number key, meaning "the element type of an array or tuple": `(typeof modes)[number]` turns `["fsrs", "sm2"] as const` into `"fsrs" | "sm2"`. Lesson 2.2 used it with `as const`.

## Generic constraints with `keyof`

[`src/app/train/flashcards/settings/page.tsx` L351-L353](../../src/app/train/flashcards/settings/page.tsx#L351-L353):

```ts
const updatePref = <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
  setPrefs((prev) => ({ ...prev, [key]: value }));
};
```

`K extends keyof UserPreferences` means "K is one of the preference keys." Then `value: UserPreferences[K]` ties the value's type to **that** key:

```ts
updatePref("algorithm", "sm2");        // ok: algorithm is "fsrs" | "sm2"
updatePref("session_size", "twenty");  // error: session_size is number
updatePref("colour", 1);               // error: not a key
```

Without the generic, you'd have to write `key: keyof UserPreferences, value: UserPreferences[keyof UserPreferences]`, which accepts `updatePref("session_size", true)` because `value` could be any preference's type. The generic **links** two parameters. This is the most useful advanced pattern for everyday code.

## Mapped types

A mapped type builds an object type by looping over keys: `{ [K in Keys]: Something }`. The built-in utility types from lesson 2.3 are just mapped types:

```ts
type MyPartial<T>  = { [K in keyof T]?: T[K] };
type MyReadonly<T> = { readonly [K in keyof T]: T[K] };
type MyRequired<T> = { [K in keyof T]-?: T[K] };          // -? removes optionality
type MyRecord<K extends PropertyKey, V> = { [P in K]: V };
```

**Key remapping** with `as` renames keys while mapping. Combined with template literal types (below):

```ts
type Getters<T> = { [K in keyof T & string as `get${Capitalize<K>}`]: () => T[K] };
// Getters<{ algorithm: "fsrs" | "sm2" }> is { getAlgorithm: () => "fsrs" | "sm2" }
```

In the repo's generated database types you'll see a strange one:

```ts
Views: { [_ in never]: never };
```

Mapping over `never` (the empty union) produces an object type with **no keys**. It's the generator's way of writing "there are no views." The difference from `{}` is that `{}` in TypeScript means "any non-null value," not "an empty object."

### Composing utility types: a real one

[`src/lib/sm2/scheduler.ts` L74](../../src/lib/sm2/scheduler.ts#L74):

```ts
function normalize(card: SM2Card): Required<Omit<SM2Card, "last_review">> & Pick<SM2Card, "last_review"> {
```

`SM2Card` ([flashcard.ts L81-L91](../../src/lib/types/flashcard.ts#L81-L91)) has several optional fields because old saved states lack them. Reading the return type inside out:

1. `Omit<SM2Card, "last_review">`: every field except `last_review`.
2. `Required<...>`: make all of those mandatory (`phase`, `step` and `lapses` are no longer optional).
3. `& Pick<SM2Card, "last_review">`: add `last_review` back, still optional.

So the type promises: "after normalizing, every field has a value, except `last_review`, which may legitimately not exist." The function body fills in `phase ?? "review"`, `step ?? 0` and so on, and TypeScript checks that it didn't miss one.

## Conditional types and `infer`

A conditional type is an `if` for types: `A extends B ? X : Y`, meaning "if A is assignable to B, then X, else Y."

```ts
type MyNonNullable<T> = T extends null | undefined ? never : T;
type A = MyNonNullable<string | null | undefined>;   // string
```

Why does that give `string` and not `never`? **Distribution**: when `T` is a bare type parameter and you pass a union, the condition is applied to each member separately and the results are unioned. `string → string`, `null → never`, `undefined → never`, and `never` disappears from unions. To stop distribution, wrap both sides: `[T] extends [null]`.

`infer` declares a type variable **inside** the condition and captures whatever is there:

```ts
type MyReturnType<F> = F extends (...args: any[]) => infer R ? R : never;
type MyAwaited<T>    = T extends PromiseLike<infer U> ? MyAwaited<U> : T;   // recursive: unwraps nested promises
type ElementOf<T>    = T extends readonly (infer U)[] ? U : never;
```

Now the repo's uses make sense. [`src/app/api/multiplayer/create-room/route.ts` L11](../../src/app/api/multiplayer/create-room/route.ts#L11):

```ts
let resolved: Awaited<ReturnType<typeof resolvePlayerSession>>;
try {
  resolved = await resolvePlayerSession(cookieCarrier.cookies);
} catch { return 503; }
```

The variable must be declared **before** the `try` so it's usable after it, but there's no exported name for what `resolvePlayerSession` resolves to. So the type is computed: the function's type → its return type (`Promise<{ playerId; session } | null>`) → unwrapped. If `resolvePlayerSession` changes shape, this line follows automatically. Same idea in [`useAuth.ts` L106](../../src/lib/hooks/useAuth.ts#L106) and, with `NonNullable`, in [`play/[roomId]/page.tsx` L194](../../src/app/play/[roomId]/page.tsx#L194).

Other built-ins worth knowing, all conditional types: `Extract<T, U>` (members of T assignable to U), `Exclude<T, U>` (the rest), `Parameters<F>` (argument tuple).

## Template literal types

Type-level template strings:

```ts
type VerseKey = `${number}:${number}`;
const ok: VerseKey = "2:255";
const bad: VerseKey = "2-255";   // error
```

The repo passes verse keys around as plain `string` today. A `VerseKey` type would catch `"2-255"` or swapped arguments at compile time, though not `"999:999"` (types can't check ranges; that still needs runtime validation). Combined with `Capitalize`, `Uppercase` and mapped types they generate names, as in `Getters` above.

## Discriminated unions with `?: undefined`

[`flashcardSession` in auth-required.ts L45-L49](../../src/lib/flashcard/auth-required.ts#L45-L49) returns:

```ts
Promise<{ session: Session; response?: undefined } | { session?: undefined; response: Response }>
```

Why the odd `response?: undefined` on the first branch? Without it, the first branch has no `response` property at all, and TypeScript won't let you read `result.response` on the union (the property doesn't exist on every member). Declaring it as optional-and-undefined on the other branch makes the property exist everywhere, so callers can write:

```ts
const result = await flashcardSession(request, carrier, getUsableSession);
if (result.response) return result.response;
result.session;   // narrowed: Session, not Session | undefined
```

The check on `response` narrows the union, and in the remaining branch `session` is guaranteed. It's a discriminated union whose discriminant is "which property is defined." Read any flashcard route to see it used.

## `satisfies`: check without widening

Three ways to put a type on a value, and they differ:

```ts
const a: Record<string, Failure> = { not_host: {...}, room_full: {...} };   // annotation
const b = { not_host: {...}, room_full: {...} } as Record<string, Failure>; // assertion
const c = { not_host: {...}, room_full: {...} } satisfies Record<string, Failure>;
```

- **Annotation** (`a`): checked, but the variable's type *becomes* `Record<string, Failure>`. The specific keys are forgotten: `a.typo` compiles (and is `undefined` at runtime).
- **Assertion** (`b`): not really checked ("trust me"). Avoid.
- **`satisfies`** (`c`): checked against the type, but the variable keeps its own precise type. `keyof typeof c` is `"not_host" | "room_full"`, and `c.typo` is an error.

The Edge Functions' `FAILURES` map ([multiplayer-rpc.ts L19](../../supabase/functions/_shared/multiplayer-rpc.ts#L19)) uses an annotation, which is correct there because it's looked up with a status string that comes from the database at runtime (`FAILURES[status]`, L85). Where a lookup table's keys are fixed and you want `keyof` to work, `satisfies` is the better tool.

## Branded types

TypeScript is **structural**: two types with the same shape are interchangeable. Every id in the repo is a `string`, so this compiles:

```ts
function kick(roomId: string, playerId: string) { ... }
kick(playerId, roomId);   // swapped, no error
```

A **brand** adds a fake property that only exists at the type level, making otherwise identical strings incompatible:

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type PlayerId = Brand<string, "PlayerId">;
type RoomId   = Brand<string, "RoomId">;

function kick(room: RoomId, player: PlayerId) { ... }
kick(pid, rid);   // error: swapped
```

You create branded values at a validation boundary (`isUuid(x) ? (x as PlayerId) : null`), and from then on the compiler tracks which string is which. At runtime nothing changes. The repo doesn't brand ids; whether it's worth it is a judgment call you can make in the capstone.

## Putting it together: how a typed database client works

`createAdminSupabaseClient()` returns `createClient<Database>(...)` ([admin.ts L10](../../src/lib/supabase/admin.ts#L10)), and from then on `from("players")` knows the columns and `rpc("touch_guest_player", ...)` knows its arguments. Here is the core of how, in a few lines:

```ts
type Tables = Database["public"]["Tables"];
type Fns    = Database["public"]["Functions"];

declare function from<T extends keyof Tables>(table: T): {
  select(): Promise<Tables[T]["Row"][]>;
  insert(row: Tables[T]["Insert"]): Promise<void>;
};
declare function rpc<F extends keyof Fns>(fn: F, args: Fns[F]["Args"]): Promise<Fns[F]["Returns"]>;

const rows = await from("rooms").select();              // rows: rooms Row[]
await from("players").insert({ display_name: "Guest 1" }); // ok: other columns have defaults
await from("players").insert({});                       // error: display_name is required
const ok = await rpc("touch_guest_player", { target_player: id });   // ok: boolean
await rpc("touch_guest_player", { player: id });        // error: wrong argument name
```

Every piece is from this lesson: a generic constrained by `keyof`, indexed access to pick `Row`/`Insert`/`Args`/`Returns` for **that** key. The real library adds conditional types that parse the `select("id, display_name")` string at the type level to narrow the result to those columns, which is template-literal-type parsing taken very far.

The catch: these types are only as true as `types.ts`. If a migration adds a column and nobody regenerates or edits `types.ts`, the compiler confidently believes the old schema. Exercise 5.2.4 in Module 05 has you compare the two by hand.

## Exercises

**2.5.1** Write `type RowOf<T extends keyof Database["public"]["Tables"]> = ...` so `RowOf<"rooms">` is the rooms row. Use it to declare a variable and hover it.

**2.5.2** Implement `MyPick<T, K extends keyof T>` and `MyOmit<T, K extends keyof any>` with mapped types (hint for Omit: `Exclude<keyof T, K>`). Test both with `@ts-expect-error` lines.

**2.5.3** Write `type Nullable<T> = { [K in keyof T]: T[K] | null }` and `type NullableKeys<T>` that gives only the keys of `T` whose type includes `null`. Apply it to the players row; you should get `"quran_foundation_uid" | "qf_email" | "avatar_url"`. (Hint: map each key to itself or `never`, then index with `[keyof T]`.)

**2.5.4** Explain why `ToArray<string | number>` is `string[] | number[]` for `type ToArray<T> = T extends unknown ? T[] : never`, and how to get `(string | number)[]` instead.

**2.5.5** Change `SIZE_CLASSES` in a scratch copy of `Spinner.tsx` to use `satisfies Record<string, string>` instead of `as const`. What happens to `keyof typeof SIZE_CLASSES`? What about with both `as const satisfies ...`?

**2.5.6** Find three more places in `src/` where a type is derived with `typeof`, `ReturnType`, `Awaited` or indexed access instead of written out. For each, say what would break, and where, if the derivation were replaced by a hand-written copy and the source later changed.

**2.5.7** Design (on paper or in the playground) a `VerseKey` branded or template-literal type and a `parseVerseKey(s: string): VerseKey | null` that validates at runtime. Where in the repo would you introduce it first, and how many call sites would need to change?

---

Next: [Checkpoint](checkpoint.md)
