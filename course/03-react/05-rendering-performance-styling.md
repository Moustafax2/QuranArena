# 3.5 Rendering, performance and styling

## Concept: conditional rendering

Since JSX is just expressions, you choose what to show with normal JavaScript:

```tsx
// 1. && : show or nothing
{error && <p role="alert">{error}</p>}

// 2. ternary : one or the other
{loading ? <Spinner /> : <PlayerList />}

// 3. early return : a whole different screen
if (!player) return <SignInPrompt />;
return <Game />;
```

`null`, `undefined`, `false` and `true` render nothing, which is why `&&` works: `false && <X />` is `false`.

**The `0` trap.** `0` *does* render (as "0"). `{items.length && <List />}` shows a stray `0` when the list is empty. Write `{items.length > 0 && <List />}`.

### In Quran Arena

[`src/components/layout/Header.tsx#L69-L96`](../../src/components/layout/Header.tsx#L69-L96) chains ternaries for the three auth states: loading shows a spinner, signed in shows the name and Logout, signed out shows Login.

[`src/components/legal/PrivacyGate.tsx`](../../src/components/legal/PrivacyGate.tsx) uses early returns: `if (status === "accepted") return children;` and `if (!signedIn) return children;`. Only if neither applies does it render the consent screen.

The play page hides the whole Scope section when only Trivia is selected (trivia questions aren't tied to a juz or surah): [`src/app/play/page.tsx#L311`](../../src/app/play/page.tsx#L311), `{selectedModes.some((m) => m !== "trivia") && (...)}`.

## Concept: lists and keys

Render a list with `map`, and give each item a `key` prop: a value that's **unique among its siblings and stable over time**, usually an id from the data.

```tsx
{chapters.map((chapter) => <SurahCard key={chapter.id} chapter={chapter} />)}
```

Why? When the list changes, React matches old and new items by key to decide what to keep, move, add or remove. With good keys, React keeps each item's state and DOM node attached to the right data.

**Don't use the array index as a key** if the list can be reordered, filtered, or have items inserted. The index of "Al-Baqarah" changes when you filter, so React would attach the wrong state to the wrong item (an input's typed text, an open/closed toggle, an animation). Index keys are acceptable only for static lists that never change order, like the words of one fixed sentence; [`src/components/flashcard/FlashcardReview.tsx#L55`](../../src/components/flashcard/FlashcardReview.tsx#L55) is that case.

### Using `key` to reset a component

A changed `key` tells React "this is a different component": it throws away the old one and its state, and mounts a fresh one. That's the clean way to reset all state when some identity changes.

[`src/app/play/[roomId]/page.tsx#L946-L947`](../../src/app/play/%5BroomId%5D/page.tsx#L946-L947):

```tsx
<GameInProgress key={gameId} gameId={gameId} ... />
```

When the host starts a rematch in the same room, `gameId` changes, so `GameInProgress` remounts with clean state: no leftover selected answer, timer or result from the previous game. Without the key, every piece of state inside would need manual resetting.

## Concept: what triggers a re-render

A component re-renders when:
1. its own state changes,
2. its parent re-renders (by default, children re-render with it, even with the same props),
3. a context it reads changes.

Re-rendering is usually cheap: React runs your function, compares the JSX with last time, and only touches the DOM where something differs. **Don't optimise until something is actually slow.** The React DevTools Profiler tab shows what rendered and why.

When something is slow, the tools are:

- **`useMemo`** for an expensive calculation:
  [`src/app/train/flashcards/browse/page.tsx#L128`](../../src/app/train/flashcards/browse/page.tsx#L128) filters and sorts the user's whole flashcard deck (possibly thousands of cards) with `useMemo`, so it only recomputes when the rows, filter, search or sort change, not on every unrelated re-render.
- **`memo(Component)`** to skip re-rendering a child whose props didn't change. The repo doesn't use it anywhere (`grep -rn "memo(" src` finds nothing), which tells you its screens haven't needed it.
- **Stable functions and objects** (`useCallback`/`useMemo`) for values passed through context or into effect dependencies (lesson 3.4).
- **`useDeferredValue` / `useTransition`** to keep typing responsive while something heavy updates. [`src/app/friends/page.tsx#L107-L108`](../../src/app/friends/page.tsx#L107-L108) uses both for friend search.

### The React Compiler lint

Remember `settle.ts` from lesson 1.1? Its comment mentions "the React Compiler lint". React's newer compiler can add memoisation automatically, and the ESLint rules that come with Next.js check that components follow the patterns it can understand. The team wrote `settle` so components could avoid `try/finally`, which that lint rule can't analyse. You don't need to know the compiler's internals, only that **lint warnings in components are worth fixing, not silencing.**

## Concept: styling with Tailwind CSS

Quran Arena doesn't use separate CSS files per component. It uses **Tailwind CSS** (version 4): you style elements with small utility classes directly in `className`.

```tsx
<div className="mx-auto max-w-3xl px-4 py-8">
//              │       │         │    └ padding top/bottom: 2rem
//              │       │         └ padding left/right: 1rem
//              │       └ max width: 48rem
//              └ horizontal margin auto (centres the block)
```

At build time, Tailwind scans every file for class names and generates CSS for exactly the ones used. Setup is tiny: [`postcss.config.mjs`](../../postcss.config.mjs) plugs Tailwind in, and [`src/app/globals.css`](../../src/app/globals.css) starts with `@import "tailwindcss";` and a `@theme` block defining custom values (like `--font-amiri`, which is what makes the `font-amiri` class on Arabic text work).

The patterns you'll see constantly:

| Pattern | Example | Means |
|---|---|---|
| Spacing | `p-4`, `px-3`, `mt-2`, `gap-3` | padding, margin, gap (1 unit = 0.25rem) |
| Layout | `flex`, `items-center`, `justify-between`, `grid`, `grid-cols-3` | flexbox and grid |
| Colour | `bg-gray-900`, `text-emerald-400`, `border-gray-800` | colour + shade 50 to 950 |
| Opacity | `bg-emerald-500/10` | colour at 10% opacity |
| Responsive | `sm:grid-cols-2 lg:grid-cols-3` | applies from that screen width up |
| States | `hover:bg-gray-800`, `disabled:opacity-50`, `focus:ring-2` | on hover, when disabled, on focus |
| Group | `group` on parent, `group-hover:bg-emerald-900/60` on child | style a child when the *parent* is hovered |
| Arbitrary | `min-h-[calc(100vh-4rem)]`, `lg:grid-cols-[1fr_320px]` | one-off values in brackets |
| Hide/show | `hidden md:flex`, `md:hidden` | different layouts for mobile/desktop |

Examples from the repo:

- [`src/components/quran/SurahCard.tsx`](../../src/components/quran/SurahCard.tsx) uses `group` on the card and `group-hover:` on the number badge, so the badge lights up when you hover anywhere on the card.
- [`src/app/quran/page.tsx#L35`](../../src/app/quran/page.tsx#L35): `grid gap-3 sm:grid-cols-2 lg:grid-cols-3` gives 1, 2 or 3 columns of surahs depending on screen width.
- [`src/components/layout/Header.tsx`](../../src/components/layout/Header.tsx) renders *two* layouts: `hidden ... md:flex` for desktop and `md:hidden` for mobile.

**Conditional classes** are built with template literals and ternaries, as in `NavLink` at [`src/components/layout/Header.tsx#L32-L36`](../../src/components/layout/Header.tsx#L32-L36):

```tsx
className={`rounded-lg px-3 py-2 transition-colors ${
  active ? "bg-emerald-600/20 text-emerald-400" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"
} ${className}`}
```

Shared colour choices live in [`src/lib/ui/colors.ts`](../../src/lib/ui/colors.ts) so "danger" and "success" look the same everywhere.

**One Tailwind rule:** never build class names by gluing strings, like `` `text-${color}-400` ``. Tailwind finds classes by scanning your source for complete names, so a constructed name won't exist in the CSS. Use a lookup object of full class strings instead, like `VARIANT_CLASSES` in `Button.tsx`.

The Tailwind CSS IntelliSense extension shows the CSS behind each class on hover. Use it while reading.

## Concept: accessibility basics in the repo

The repo pays attention to accessibility. Things to notice and copy:

- `aria-label` on icon-only buttons: [`BookmarkButton.tsx#L12`](../../src/components/ui/BookmarkButton.tsx#L12) says "Remove bookmark" or "Add bookmark", because a screen reader can't describe an SVG.
- `aria-hidden="true"` on decorative icons (`Spinner`, the icons on `/play`) so screen readers skip them.
- `sr-only` text: visible only to screen readers, e.g. `<span className="sr-only">, selected</span>` on the selected game-mode cards in [`src/app/play/page.tsx`](../../src/app/play/page.tsx).
- `role="alert"` on error messages ([`PrivacyGate.tsx`](../../src/components/legal/PrivacyGate.tsx)) so they're announced when they appear.
- Real `<button>`s for actions and `<Link>`s for navigation, which work with the keyboard for free.
- `lang="ar"` on Arabic text.

Icons come from the `lucide-react` package: `import { Target, BookOpen } from "lucide-react"`, rendered like any component.

## Exercises

**3.5.1** On the scratch page, render all 114 surahs from `CHAPTERS_DATA` (`@/lib/data/chapters-data`) with a search box that filters them. Give each row a checkbox (uncontrolled, just `<input type="checkbox" />`). Use `key={index}`, check a few boxes, then type in the search box. What goes wrong? Switch to `key={chapter.id}` and repeat.

**3.5.2** Add a "Reset" button to your stopwatch page that resets by changing a `key` on the stopwatch component, instead of calling `reset()`. Why does that work?

**3.5.3** Restyle your `VerseKeyBadge` from 3.1.2 so that: it's a pill (`rounded-full`), it has a hover state, it shows in a 2-column grid on mobile and 6 on large screens (wrap several in a grid), and its colour comes from a `Record<"normal" | "highlighted" | "wrong", string>` lookup.

**3.5.4** Open `/play` in the browser, open DevTools, and shrink the window from wide to narrow. Find the Tailwind classes in [`src/app/play/page.tsx`](../../src/app/play/page.tsx) responsible for each layout change you see.

**3.5.5** Use the React DevTools Profiler: record while typing in the friend search on `/play` (signed in) or the surah filter on `/play` with "By Surah" scope. Which components re-render on each keystroke? Is anything slow?

**3.5.6** Clean-up: delete your scratch page (`rm -r src/app/scratch`) when you've finished the module.

---

Next: [Checkpoint](checkpoint.md)
