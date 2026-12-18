# 3.2 State and events

## Concept: state

Props come from outside. **State** is data a component owns and can change. When state changes, React calls the component function again (a *re-render*) and updates the screen to match.

```tsx
"use client";
import { useState } from "react";

function Counter() {
  const [count, setCount] = useState(0);   // initial value 0
  return <button onClick={() => setCount(count + 1)}>Pressed {count} times</button>;
}
```

`useState(initial)` returns a pair, destructured as an array (lesson 1.2):
- `count`: the current value for **this render**,
- `setCount`: a function that asks React to store a new value and re-render.

Why can't you just use a normal variable? Because the component function runs from scratch on every render. A `let count = 0` inside it would reset to 0 every time, and changing it wouldn't tell React to re-render. `useState` keeps the value alive between renders *and* triggers the re-render.

```mermaid
sequenceDiagram
    participant U as User
    participant R as React
    participant C as Counter()
    R->>C: render (count = 0)
    C-->>R: <button>Pressed 0 times</button>
    U->>R: click
    R->>R: setCount(1) queued
    R->>C: render again (count = 1)
    C-->>R: <button>Pressed 1 times</button>
    R->>R: update only the changed text in the DOM
```

### The rules of hooks

Functions starting with `use` (`useState`, `useEffect`, `useAuth`...) are **hooks**. Two rules, which the linter enforces:

1. Only call hooks **at the top level** of a component or another hook: never inside `if`, loops, or nested functions.
2. Only call them from React components or custom hooks, not from ordinary functions.

React identifies each `useState` by the *order* it's called in. If one were inside an `if`, the order could change between renders and React would hand the wrong state to the wrong variable.

## Concept: state is a snapshot

Inside one render, `count` is a fixed value. Calling `setCount` doesn't change the variable you're holding; it schedules a new render where `count` will be the new value.

```tsx
function handleClick() {
  setCount(count + 1);
  setCount(count + 1);
  console.log(count);   // still the old value!
}
// After the click, count went up by 1, not 2: both calls computed "old + 1".
```

When the new value depends on the old one, pass an **updater function** instead. React calls it with the latest value:

```tsx
setCount((prev) => prev + 1);
setCount((prev) => prev + 1);   // now goes up by 2
```

### In Quran Arena

[`src/app/play/page.tsx#L99-L117`](../../src/app/play/page.tsx#L99-L117), the game setup screen, uses updater functions for every toggle:

```tsx
function toggleJuz(juz: number) {
  setSelectedJuz((prev) =>
    prev.includes(juz) ? prev.filter((j) => j !== juz) : [...prev, juz]
  );
}
```

Notice it **never mutates** `prev`. It returns a new array: `filter` to remove, spread to add. React decides whether to re-render by checking whether the new state is a *different object* from the old one (`Object.is`). If you did `prev.push(juz); return prev;`, it would be the same array, React would see "no change", and the screen wouldn't update. This is exactly why Module 01 spent time on immutable updates.

`toggleMode` (just above it) adds a rule: you can't deselect the last game mode, so it returns `prev` unchanged in that case.

## Concept: events

Event props (`onClick`, `onChange`, `onSubmit`, `onKeyDown`...) take a **function**. React calls it with an event object when the event happens.

```tsx
<button onClick={handleSave}>Save</button>              // pass the function
<button onClick={() => remove(user.id)}>Remove</button> // wrap it to pass arguments
<button onClick={handleSave()}>Save</button>            // ✗ WRONG: calls it during render
```

The third line is a classic bug: it *calls* `handleSave` while rendering and passes its return value as the handler.

For forms, call `event.preventDefault()` in `onSubmit` to stop the browser's default full-page reload.

## Concept: controlled inputs

A **controlled input** gets its value from state and reports changes back:

```tsx
const [query, setQuery] = useState("");
<input value={query} onChange={(e) => setQuery(e.target.value)} />
```

The input always shows `query`; typing calls `setQuery`, which re-renders with the new value. Because React holds the value, you can transform or validate it as the user types.

### In Quran Arena

- [`src/components/search/SearchBar.tsx#L42-L48`](../../src/components/search/SearchBar.tsx#L42-L48) is a plain controlled input. Its initial value comes from the URL: `useState(searchParams.get("q") || "")` at line 9, so the box isn't empty after a search.
- The room-code box on `/play`, [`src/app/play/page.tsx#L530-L531`](../../src/app/play/page.tsx#L530-L531), transforms as you type: `onChange={(e) => setRoomCode(e.target.value.toUpperCase())}`. Room codes are uppercase, so the input simply can't hold lowercase.

## Concept: async handlers, loading and error state

A typical user action: set "busy", call the API, handle success or failure, clear "busy".

[`src/app/play/page.tsx#L170-L195`](../../src/app/play/page.tsx#L170-L195), creating a multiplayer room:

```tsx
async function handleCreateRoom() {
  if (!player || selectedModes.length === 0) return;
  setCreating(true);
  setError(null);
  try {
    const response = await fetch("/api/multiplayer/create-room", {
      method: "POST",
      headers: multiplayerHeaders(),
      body: JSON.stringify({ game_mode: primaryMode, settings: buildSettings(), invitees: selectedInvitees }),
    });
    const data = (await response.json()) as { code?: string; error?: string };
    if (!response.ok || !data.code) throw new Error(data.error ?? "Failed to create room.");
    setSelectedInvitees([]);
    router.push(`/play/${data.code}?mode=${primaryMode}`);   // go to the room page
  } catch (err) {
    setError((err as Error).message);
  } finally {
    setCreating(false);
  }
}
```

Then the JSX uses `creating` to disable the button and show "Creating…", and shows `error` if it's set. Every network action in the app follows this shape. You saw why `settle.ts` exists as an alternative to `try/finally` in lesson 1.1.

## Concept: derived values are not state

If a value can be **computed** from props or state, compute it during render. Don't store it in its own `useState`.

```tsx
// ✗ Duplicated state that can drift out of sync
const [filtered, setFiltered] = useState(chapters);
// ...and then remember to update it every time search changes...

// ✓ Derived during render
const filtered = chapters.filter((c) => c.name_simple.includes(search));
```

[`src/app/play/page.tsx#L218-L228`](../../src/app/play/page.tsx#L218-L228) does this right: `filteredSurahs`, `canCreate` and `selectedModeLabels` are plain `const`s recomputed each render from state. Ask yourself, for any piece of state: "could I calculate this from something else I already have?" If yes, it shouldn't be state.

## Concept: lifting state up

When two components need the same data, the state lives in their **closest common parent**, which passes the value down as a prop and a function to change it.

[`src/components/social/UserInvitePicker.tsx`](../../src/components/social/UserInvitePicker.tsx), the "invite friends" search box on `/play`, doesn't own the list of chosen friends. It receives it:

```tsx
// src/components/social/UserInvitePicker.tsx#L7-L12
interface UserInvitePickerProps {
  selectedUsers: SocialUserSummary[];
  onChange: (users: SocialUserSummary[]) => void;
  disabled?: boolean;
  maxSelected?: number;
}
```

and the play page owns it, [`src/app/play/page.tsx#L456-L460`](../../src/app/play/page.tsx#L456-L460):

```tsx
<UserInvitePicker selectedUsers={selectedInvitees} onChange={setSelectedInvitees} disabled={creating} />
```

Why? Because the play page also needs the list: it sends `selectedInvitees` when creating the room. Data flows **down** as props; changes flow **up** through callback props. This one-way flow is what makes React apps predictable.

```mermaid
flowchart TD
    PP["PlayPage<br/>state: selectedInvitees"] -->|"selectedUsers (data down)"| UIP["UserInvitePicker<br/>state: query, results"]
    UIP -->|"onChange(newList) (event up)"| PP
    PP -->|"invitees in request body"| API["POST /api/multiplayer/create-room"]
```

The picker *does* own `query` and `results`, because nothing else needs them. **Keep state as low as possible, and only as high as necessary.**

## Exercises

**3.2.1** On your scratch page, build a counter with + and − buttons and a "reset" button. Make + use an updater function. Add a button that calls `setCount(count + 1)` three times in one handler, and another that calls `setCount((c) => c + 1)` three times. Explain the difference you see.

**3.2.2** Build a mini version of the juz selector: 30 buttons (use `Array.from`), clicking toggles a juz in a `number[]` state, selected ones are highlighted, and a line below says `Juz 1, 5, 30` sorted (or "All Quran" when empty). Compare yours to `toggleJuz` and `scopeLabel` in [`src/app/play/page.tsx`](../../src/app/play/page.tsx).

**3.2.3** Now break it on purpose: change your toggle to mutate (`prev.push(juz); return prev;`). What happens on screen? Explain using `Object.is`.

**3.2.4** Build a controlled text input for a verse key that only accepts digits and `:` (strip anything else in `onChange`), and below it shows "valid" or "invalid" using your `isVerseKey` guard from exercise 2.2.2. Is "valid/invalid" state or derived?

**3.2.5** In [`src/app/play/page.tsx`](../../src/app/play/page.tsx), list every `useState`. For each one, answer: is it UI state (what's shown) or request state (loading/error)? Is any of it derivable from the others? Then list who would need to change if you added a "time per question" picker (find `time_per_question` in `buildSettings`).

**3.2.6** Finish your answer to 3.1.5: in [`src/components/quran/VerseDisplay.tsx`](../../src/components/quran/VerseDisplay.tsx) (or wherever `BookmarkButton` is used; use Find All References), who owns the bookmarked state, and why is it lifted that high?

---

Next: [3.3 Effects and refs](03-effects-and-refs.md)
