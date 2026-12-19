# 3.1 Components, JSX and props

## Concept: a component is a function that returns UI

```tsx
function Greeting() {
  return <h1>Salam!</h1>;
}
```

That's a complete React component. Rules:

- It's a function whose name **starts with a capital letter**. React uses the capital to tell your components (`<Greeting />`) apart from HTML tags (`<h1>`).
- It returns **JSX**: HTML-like syntax that describes what to show.
- You use it like a tag: `<Greeting />`.

## Concept: JSX

JSX looks like HTML but it's JavaScript. The build step turns each tag into a function call:

```tsx
<h1 className="title">Salam</h1>
// becomes roughly:
React.createElement("h1", { className: "title" }, "Salam")
```

That's why `useAuth.ts` (a `.ts` file, where JSX isn't allowed) calls `createElement(AuthContext.Provider, { value }, children)` directly at [`src/lib/hooks/useAuth.ts#L176`](../../src/lib/hooks/useAuth.ts#L176). Same thing, without the syntax.

Differences from HTML that trip people up:

| HTML | JSX | Why |
|---|---|---|
| `class="..."` | `className="..."` | `class` is a reserved word in JavaScript |
| `for="..."` | `htmlFor="..."` | same reason |
| `onclick="..."` | `onClick={fn}` | camelCase, and you pass a function, not a string |
| `<br>`, `<img ...>` | `<br />`, `<img ... />` | every tag must be closed |
| `style="color: red"` | `style={{ color: "red" }}` | an object, camelCased properties |
| `stroke-width="1.5"` | `strokeWidth={1.5}` | attributes are camelCase |

**Curly braces `{ }` switch from JSX back to JavaScript.** Inside them you can put any *expression* (something that produces a value), but not statements like `if` or `for`:

```tsx
<span>{chapter.verses_count} verses</span>
<a href={`/quran/surah/${chapter.id}`}>...</a>
<p>{isBookmarked ? "Saved" : "Save"}</p>
```

**One root element.** A component must return a single element. To return several siblings without adding an extra `<div>`, wrap them in a **fragment**: `<>...</>`. See [`src/components/layout/Header.tsx#L74-L88`](../../src/components/layout/Header.tsx#L74-L88), which returns a link and a button side by side.

**Comments** inside JSX are `{/* like this */}`. [`src/app/play/page.tsx`](../../src/app/play/page.tsx) uses them to label sections.

## Concept: props

Props are a component's inputs, passed like HTML attributes. The component receives them as a single object, which is almost always destructured right in the parameter list (lesson 1.2):

```tsx
function SurahTitle({ name, versesCount }: { name: string; versesCount: number }) {
  return <h2>{name} ({versesCount} verses)</h2>;
}

<SurahTitle name="Al-Fatihah" versesCount={7} />
```

- String props can use quotes: `name="Al-Fatihah"`. Everything else needs braces: `versesCount={7}`, `active={true}`, `onToggle={handleToggle}`.
- A prop with no value means `true`: `<input disabled />`.
- **Props are read-only.** A component never changes its own props. If something needs to change, it's state (lesson 3.2), owned by whichever component should control it.

### In Quran Arena: `SurahCard`

[`src/components/quran/SurahCard.tsx`](../../src/components/quran/SurahCard.tsx) is the card for each surah on the `/quran` page. The whole file:

```tsx
import Link from "next/link";
import type { Chapter } from "@/lib/types";

export function SurahCard({ chapter }: { chapter: Chapter }) {
  return (
    <Link href={`/quran/surah/${chapter.id}`} className="group flex items-center gap-4 ...">
      <div className="...">{chapter.id}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-white">{chapter.name_simple}</h3>
          <span lang="ar" translate="no" className="font-amiri text-lg text-gray-300">
            {chapter.name_arabic}
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <span>{chapter.translated_name.name}</span>
          <span>·</span>
          <span>{chapter.verses_count} verses</span>
          ...
        </div>
      </div>
    </Link>
  );
}
```

It takes one prop, `chapter`, typed with the `Chapter` interface from Module 02. There's no state and no logic: given a chapter, it describes a card. Components like this are called *presentational* and are the easiest kind to reason about. Note `lang="ar"` and `translate="no"` on the Arabic name: they tell screen readers the language and stop the browser's auto-translate from mangling Quranic text.

And here's where it's used, [`src/app/quran/page.tsx#L35-L39`](../../src/app/quran/page.tsx#L35-L39):

```tsx
<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
  {chapters.map((chapter) => (
    <SurahCard key={chapter.id} chapter={chapter} />
  ))}
</div>
```

`map` (lesson 1.2) turns 114 chapter objects into 114 `<SurahCard>` elements. The `key` prop is explained in lesson 3.5.

## Concept: `children`

Whatever you put *between* a component's opening and closing tags arrives as a special prop called `children`:

```tsx
function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border p-4">{children}</div>;
}

<Card>
  <h2>Al-Fatihah</h2>
  <p>7 verses</p>
</Card>
```

`React.ReactNode` is the type for "anything React can render": elements, strings, numbers, `null`, arrays of those.

`children` is how *layout* and *wrapper* components work. [`src/app/layout.tsx`](../../src/app/layout.tsx) receives the current page as `children` and places it inside `<main>` between the header and footer. [`src/app/providers.tsx`](../../src/app/providers.tsx) wraps `children` in several providers (lesson 3.4).

## Concept: default props and rest props

Destructuring defaults (lesson 1.2) give props default values. Rest syntax collects every *other* prop so you can pass them through:

### In Quran Arena: `Button`

[`src/components/ui/Button.tsx`](../../src/components/ui/Button.tsx) is the app's shared button. It's short but uses a lot from Modules 01 and 02, so read it slowly:

```tsx
export function Button({
  variant = "primary",       // default prop values
  size = "md",
  className = "",
  children,
  ...props                   // everything else: onClick, disabled, type, href...
}: ButtonProps) {
  const classes = `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`;

  if (props.href !== undefined) {
    const { href, ...rest } = props as ButtonAsLink;
    return <Link href={href} className={classes} {...rest}>{children}</Link>;
  }

  const rest = props as ButtonHTMLAttributes<HTMLButtonElement>;
  return <button className={classes} {...rest}>{children}</button>;
}
```

- `{...rest}` in JSX **spreads** an object into props: every key becomes an attribute. So `<Button onClick={save} disabled>` passes `onClick` and `disabled` through to the real `<button>`.
- `VARIANT_CLASSES` and `SIZE_CLASSES` are `Record<ButtonVariant, string>` lookups (lesson 2.3), so an invalid variant is a type error.
- If you pass `href`, it renders a link styled as a button; otherwise a `<button>`. The types at [lines 30-36](../../src/components/ui/Button.tsx#L30-L36) make that a discriminated union (lesson 2.2) keyed on whether `href` is a string or `undefined`, so TypeScript won't let you pass link-only attributes to a real button.

## Concept: components compose

Big UIs are small components nested inside each other. The `Header` defines a private helper component, `NavLink`, in the same file ([`src/components/layout/Header.tsx#L16-L41`](../../src/components/layout/Header.tsx#L16-L41)), uses it five times, and only exports `Header`. Splitting a component this way is normal: if a chunk of JSX repeats or has a clear name, make it a component.

```mermaid
flowchart TD
    RL["RootLayout<br/>src/app/layout.tsx"] --> P["Providers"]
    P --> H["Header"]
    H --> NL["NavLink × 5"]
    H --> SP["Spinner (while loading)"]
    P --> M["main: the current page<br/>(children)"]
    M --> QP["QuranHomePage"]
    QP --> SB["SearchBar"]
    QP --> SC["SurahCard × 114"]
    P --> F["Footer"]
```

## Exercises

To experiment, create a throw-away page. Tell git to ignore it on your machine so you can't commit it by accident:

```bash
mkdir -p src/app/scratch
echo "src/app/scratch/" >> .git/info/exclude
```

Then create `src/app/scratch/page.tsx`:

```tsx
"use client";
export default function Scratch() {
  return <div className="p-8 text-white">Scratch page</div>;
}
```

and open http://localhost:3000/scratch. (`"use client"` and `export default` are Next.js requirements covered in Module 04.)

**3.1.1** On the scratch page, render a `SurahCard` for a hand-written chapter object. You'll need to satisfy the `Chapter` type; let the red squiggles guide you. Then render three of them from an array with `map`.

**3.1.2** Write a `VerseKeyBadge` component that takes `verseKey: string` and an optional `highlighted?: boolean` (default `false`), and renders the key in a rounded box that's emerald when highlighted and gray otherwise. Use it with and without `highlighted`.

**3.1.3** Use the shared `Button` on the scratch page in all four variants, once as a link (`href="/quran"`) and once with `disabled`. Then try `<Button variant="purple">` and read the type error.

**3.1.4** Open the React DevTools Components tab on `/quran`. Find a `SurahCard` and look at its props. Find `Header` and walk up the tree to the root. Write down the chain of components from the root to `SurahCard`.

**3.1.5** Read [`src/components/ui/BookmarkButton.tsx`](../../src/components/ui/BookmarkButton.tsx). It has no state. Where does `isBookmarked` come from, and who decides what happens on click? Why is it designed this way instead of the button storing its own "bookmarked" state? (You'll answer this more fully after lesson 3.2.)

---

Next: [3.2 State and events](02-state-and-events.md)
