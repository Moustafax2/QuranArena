# 3.3 Effects and refs

Components should be *pure*: given the same props and state, render the same JSX, with no side effects. But apps must do side-effecty things: fetch data, start timers, listen to window events, play audio. **Effects** are where that code lives.

## Concept: `useEffect`

```tsx
useEffect(() => {
  // runs AFTER React has updated the screen
  // ... start something: a timer, a subscription, a fetch ...

  return () => {
    // cleanup: runs before the effect runs again, and when the component is removed
    // ... stop that something ...
  };
}, [dependencies]);
```

An effect **synchronises your component with something outside React**: the network, a timer, the browser window, an `<audio>` element. That's the mental model to hold on to. It's not "code that runs on mount"; it's "keep this external thing in sync with these values".

### The dependency array

| You write | The effect runs |
|---|---|
| `useEffect(fn)` | after **every** render (rarely what you want) |
| `useEffect(fn, [])` | once, after the first render (cleanup when removed) |
| `useEffect(fn, [a, b])` | after the first render, and again whenever `a` or `b` changed |

**Every value from the component that the effect uses must be in the array.** The linter (`react-hooks/exhaustive-deps`) warns when one is missing. If you leave one out, the effect keeps using a stale value from an old render: a classic bug.

```mermaid
sequenceDiagram
    participant R as React
    participant E as Effect for roomId
    R->>E: first render, roomId = "ABC123": run effect (start polling ABC123)
    R->>R: re-render, roomId unchanged: effect does nothing
    R->>E: roomId changes to "XYZ789": run cleanup (stop polling ABC123)
    R->>E: run effect again (start polling XYZ789)
    R->>E: component removed: run cleanup (stop polling XYZ789)
```

### In development, effects run twice

In development mode React deliberately mounts each component, unmounts it, and mounts it again, running your effect, its cleanup, then the effect again. This is **Strict Mode**, and it's there to catch effects with missing or broken cleanup. If you see two fetches in the Network tab during `npm run dev`, that's why. It doesn't happen in production.

## Example 1: polling, revisited

You've read [`src/lib/hooks/useRoom.ts`](../../src/lib/hooks/useRoom.ts) twice already. Now you can see the whole thing as an effect:

```tsx
export function useRoom(roomId: string | null) {
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!roomId) return;                  // nothing to sync with
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() { /* fetch, setPlayers..., then setTimeout(poll, 2000) */ }
    void poll();
    return () => { cancelled = true; clearTimeout(timer); };   // cleanup
  }, [roomId]);                           // re-sync when the room changes

  return { players: roomId ? players : [], isConnected: Boolean(roomId && isConnected), error };
}
```

Why does it need `cancelled` *and* `clearTimeout`? `clearTimeout` stops a poll that's scheduled but hasn't started. But if a fetch is already in flight when the cleanup runs, it will finish later and try to call `setPlayers` for a room you've left. The `cancelled` flag (a closure, lesson 1.1) makes that late response do nothing.

## Example 2: race conditions and `AbortController`

[`src/components/social/UserInvitePicker.tsx#L31-L72`](../../src/components/social/UserInvitePicker.tsx#L31-L72) searches friends as you type. Typing "ab" then "abc" quickly fires two requests. If the "ab" response arrives *after* "abc", the list would show the wrong results. This is a **race condition**.

```tsx
useEffect(() => {
  if (disabled || deferredQuery.length < 2) { setResults([]); setLoading(false); setError(null); return; }

  const controller = new AbortController();
  async function searchUsers() {
    setLoading(true);
    try {
      const response = await fetch(`/api/social/users/search?query=${encodeURIComponent(deferredQuery)}...`,
        { signal: controller.signal, cache: "no-store" });
      // ...setResults
    } catch (searchError) {
      if ((searchError as Error).name === "AbortError") return;   // we cancelled it: ignore
      // ...setError
    } finally {
      setLoading(false);
    }
  }
  void searchUsers();
  return () => controller.abort();    // cleanup cancels the old request
}, [deferredQuery, disabled]);
```

When `deferredQuery` changes, the cleanup aborts the previous request before the new one starts, so a stale response can never land. `AbortController` is a browser API: pass its `signal` to `fetch`, and `controller.abort()` makes that fetch reject with an `AbortError`. It's the same job as the `cancelled` flag, but it also stops the network request itself.

(`useDeferredValue(query.trim())` at line 26 lets React keep the input responsive while typing and update `deferredQuery` slightly behind. It's a React 18+ performance hook; for now, read it as "the query, a moment later".)

## Example 3: debouncing with a ref

[`src/components/search/SearchBar.tsx#L9-L24`](../../src/components/search/SearchBar.tsx#L9-L24) waits until you stop typing for 400 ms before searching, so it doesn't navigate on every keystroke. This is called **debouncing**.

```tsx
const [query, setQuery] = useState(searchParams.get("q") || "");
const timerRef = useRef<ReturnType<typeof setTimeout>>(null);

useEffect(() => {
  if (timerRef.current) clearTimeout(timerRef.current);
  timerRef.current = setTimeout(() => {
    if (query.trim()) router.push(`/quran/search?q=${encodeURIComponent(query.trim())}`);
  }, 400);
  return () => { if (timerRef.current) clearTimeout(timerRef.current); };
}, [query, router]);
```

Each keystroke changes `query`, which re-runs the effect: the cleanup cancels the previous timer, and a new 400 ms timer starts. Only the last one survives long enough to fire.

## Concept: `useRef`

`useRef(initial)` gives you a box, `{ current: initial }`, that:

- **survives re-renders** (like state), but
- **changing `ref.current` does not trigger a re-render** (unlike state).

Use a ref for values the component needs to remember but that don't affect what's drawn: timer ids, the previous value of something, a handle to a browser object.

| | `useState` | `useRef` |
|---|---|---|
| Survives re-renders | yes | yes |
| Changing it re-renders | yes | no |
| Read during render to decide the UI | yes | no (avoid) |
| Typical use | what's on screen | timer ids, DOM elements, "have I already done X" flags |

### In Quran Arena

- **A browser object:** [`src/lib/hooks/useAudioPlayer.ts#L7-L23`](../../src/lib/hooks/useAudioPlayer.ts#L7-L23) keeps one `HTMLAudioElement` for the surah audio player in `audioRef`, created lazily the first time it's needed. A new `Audio()` on every render would restart playback constantly.
- **Event listeners on that object:** [lines 25-49](../../src/lib/hooks/useAudioPlayer.ts#L25-L49) are an effect that subscribes to the audio element's `timeupdate`, `durationchange`, `ended` and `error` events and copies the values into state, so the progress bar re-renders. The cleanup removes exactly the listeners it added. Every `addEventListener` in an effect needs a matching `removeEventListener` in its cleanup, or you get leaks and duplicate handlers.
- **"Have I already done X" flags:** [`src/lib/hooks/useGame.ts#L8-L9`](../../src/lib/hooks/useGame.ts#L8-L9) uses `lastRound` and `shownResult` refs so that each round's result screen is shown exactly once, even though the game is re-polled every second.
- **DOM elements:** `<input ref={inputRef} />` makes `inputRef.current` the real DOM node, so you can call `inputRef.current.focus()`. Search the repo with `grep -rn "ref={" src` to find examples.

## Example 4: listening to the window

[`src/components/legal/PrivacyGate.tsx#L18-L52`](../../src/components/legal/PrivacyGate.tsx#L18-L52) re-checks the user's privacy consent every 30 seconds, when the tab regains focus, and when another tab clears storage. It registers four event listeners and one interval, and its cleanup removes all of them. The comments mention "audit H6": read them for the reasons behind each choice. This is a realistic, production-grade effect, and you now have everything you need to read it line by line.

## Concept: you might not need an effect

Effects are for syncing with *external* systems. Common misuses:

- **Computing derived data.** Don't `useEffect(() => setFiltered(...), [search])`. Compute it during render (lesson 3.2).
- **Responding to a user event.** Don't set a flag in a click handler and react to it in an effect. Do the work in the handler.
- **Resetting state when a prop changes.** Give the component a different `key` instead (lesson 3.5).

The React docs page ["You Might Not Need an Effect"](https://react.dev/learn/you-might-not-need-an-effect) is one of the most valuable pages in React's documentation. Read it after this lesson.

## Exercises

**3.3.1** On your scratch page, build a stopwatch: Start, Stop, Reset buttons, showing seconds with one decimal. Use `setInterval` inside an effect that depends on a `running` state, and clean it up. Then remove the cleanup and click Start/Stop a few times. Describe what goes wrong and why.

**3.3.2** Build a surah-name lookup: a number input (1 to 114) and, below it, the surah's English name fetched from `https://api.quran.com/api/v4/chapters/{id}`. Use an effect with `AbortController`. Test the race condition by quickly typing and deleting numbers with the Network tab throttled to "Slow 3G". Then remove the abort and try to see wrong results.

**3.3.3** Add a 400 ms debounce to 3.3.2, using a ref like `SearchBar` does.

**3.3.4** Read the full effect in [`src/lib/hooks/useGame.ts#L10-L41`](../../src/lib/hooks/useGame.ts#L10-L41). Answer:
- What are its dependencies, and what makes it restart?
- What does it do when the response isn't OK?
- Line 21 picks `round`. In plain English, which round does it pick, and what does `.at(-1)` do?
- Why are `lastRound` and `shownResult` refs and not state?

**3.3.5** In [`src/components/legal/PrivacyGate.tsx`](../../src/components/legal/PrivacyGate.tsx), the effect has an empty dependency array `[]`. List every external thing it subscribes to, and check that the cleanup undoes each one.

---

Next: [3.4 Context and custom hooks](04-context-and-custom-hooks.md)
