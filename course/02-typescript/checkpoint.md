# Module 02 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** What's the difference between these two fields? Give an example of data for each that's allowed by one but not the other.

```ts
interface A { audio?: string }
interface B { audio: string | null }
```

**2.** Why doesn't this compile, and what's the smallest fix?

```ts
function label(id: number | null): string {
  return `Surah ${id.toString()}`;
}
```

**3.** A route does this. Name two problems.

```ts
const body = (await request.json()) as { chapterId: number; verseNumber: number };
await saveBookmark(body.chapterId, body.verseNumber);
```

**4.** Using this type, what is the type of `event.payload` inside `case "round:end":`? What feature makes that work?

```ts
type GameEvent =
  | { type: "round:start"; payload: RoundData }
  | { type: "round:end"; payload: RoundResult };
```

**5.** Write the signature (just the first line) of a generic function `last` that returns the last item of any array, or `undefined` if it's empty.

**6.** `MODE_LABELS` is typed `Record<DashboardMode, string>`. What happens when someone adds a new mode to `DashboardMode` but forgets `MODE_LABELS`? Why is that better than typing it `Record<string, string>`?

**7.** What does `@/lib/api` resolve to, and which file configures that?

**8.** You run `npm run dev` and the app works, but Vercel's build fails with a type error. How is that possible, and what command should you run before pushing?

**9.** Why is `unknown` a better type than `any` for a caught error or a request body?

**10.** Why is `supabase/functions` excluded from `tsconfig.json`?

## Advanced (after lesson 2.5)

**11.** What does `keyof typeof SIZE_CLASSES` evaluate to in `Spinner.tsx`, and why is deriving it better than writing the union by hand?

**12.** In `updatePref<K extends keyof UserPreferences>(key: K, value: UserPreferences[K])`, what mistake does the generic prevent that `(key: keyof UserPreferences, value: UserPreferences[keyof UserPreferences])` would allow?

**13.** Why does `create-room/route.ts` declare `let resolved: Awaited<ReturnType<typeof resolvePlayerSession>>` instead of naming a type?

**14.** What's the difference between `const x: T = {...}` and `const x = {...} satisfies T`?
