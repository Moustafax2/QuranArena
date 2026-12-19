# 3.4 Context and custom hooks

## Concept: custom hooks

A **custom hook** is just a function whose name starts with `use` and which calls other hooks. It lets you pull stateful logic out of a component so it can be reused and read separately.

```tsx
function useToggle(initial = false) {
  const [on, setOn] = useState(initial);
  const toggle = () => setOn((v) => !v);
  return [on, toggle] as const;
}

// in any component:
const [showTranslation, toggleTranslation] = useToggle();
```

Each component that calls a custom hook gets **its own independent copy** of that state. Hooks share *logic*, not *data*. (Sharing data is what context is for, below.)

### In Quran Arena

[`src/lib/hooks/`](../../src/lib/hooks/) holds the app's custom hooks:

| Hook | What it encapsulates |
|---|---|
| `useRoom(roomId)` | polling the lobby's player list |
| `useGame(gameId, playerId, guestPlayerId)` | polling game state, plus `submitAnswer` and `pressBuzzer` actions |
| `useAuth()` | the signed-in user (via context, below) |
| `useBookmarks()` | loading and toggling bookmarks, synced with Quran.com when allowed |
| `useAudioPlayer()` | full-surah audio playback |
| `useVerseAudioPlayer()` | verse-by-verse playback with repeat settings |
| `useVerseAudioFiles()` | fetching the audio file list for a reciter |

The multiplayer room page, [`src/app/play/[roomId]/page.tsx`](../../src/app/play/%5BroomId%5D/page.tsx), is over 1,500 lines. Imagine it with the polling, timers and fetches of `useRoom` and `useGame` pasted inline. Hooks are what keep it readable: the page asks for `{ gameState, submitAnswer }` and doesn't care how they work.

`useGame` returns an object of state plus action functions ([`src/lib/hooks/useGame.ts#L98`](../../src/lib/hooks/useGame.ts#L98): `return { gameState, submitAnswer, pressBuzzer };`). That's the most common shape for a custom hook's return value.

## Concept: `useCallback` and `useMemo`

Every render creates **new** function and object values. Usually that's fine. But sometimes identity matters:

- A function or object is in an effect's dependency array: a new one every render would re-run the effect every render.
- A function or object is passed through context: a new one every render would re-render every consumer.

`useCallback` and `useMemo` keep the same value between renders until their dependencies change:

```tsx
const submitAnswer = useCallback(async (roundId: string, key: string) => {
  /* ... uses gameId, playerId ... */
}, [gameId, playerId]);      // same function until gameId or playerId changes

const value = useMemo(() => ({ ...state, logout, refresh }), [state, logout, refresh]);
```

`useCallback(fn, deps)` is just `useMemo(() => fn, deps)`. Don't sprinkle them everywhere "for performance"; use them when identity matters, as above. Lesson 3.5 says more.

## Concept: context

Passing a prop through five layers of components that don't use it, just so the bottom one can, is called **prop drilling**. It's tedious and fragile. **Context** lets a component provide a value that any descendant can read directly, however deep.

Three steps:

```tsx
// 1. Create the context (once, at module level)
const ThemeContext = createContext<"dark" | "light">("dark");

// 2. Provide a value somewhere up the tree
<ThemeContext.Provider value="light">
  <Page />
</ThemeContext.Provider>

// 3. Read it anywhere below
function Deep() {
  const theme = useContext(ThemeContext);   // "light"
}
```

When the provided `value` changes, every component that reads that context re-renders.

### In Quran Arena: the verse player

On a surah page, many components need the verse audio player: every verse's play button, the highlighted "now playing" verse, the reciter dropdown, and the player bar at the bottom. They're scattered through the tree.

[`src/contexts/VersePlayerContext.tsx`](../../src/contexts/VersePlayerContext.tsx) solves it in the standard pattern. Read the whole file (76 lines):

1. **Type the value** ([L7-L25](../../src/contexts/VersePlayerContext.tsx#L7-L25)): `VersePlayerContextValue` lists the state (`isPlaying`, `currentVerseKey`...) and the actions (`play`, `pause`, `skipForward`...).
2. **Create the context** with `null` as the default ([L27](../../src/contexts/VersePlayerContext.tsx#L27)).
3. **A guarded hook** ([L29-L33](../../src/contexts/VersePlayerContext.tsx#L29-L33)):
   ```tsx
   export function useVersePlayer(): VersePlayerContextValue {
     const ctx = useContext(VersePlayerContext);
     if (!ctx) throw new Error("useVersePlayer must be used within VersePlayerProvider");
     return ctx;
   }
   ```
   Consumers call `useVersePlayer()`, never `useContext` directly. The `null` check gives a clear error if someone uses it outside the provider, and narrows the type (lesson 2.2) so callers never deal with `null`.
4. **The provider component** ([L41-L76](../../src/contexts/VersePlayerContext.tsx#L41-L76)) calls the `useVerseAudioPlayer()` custom hook to get the real player, adds the chapter info, and provides it.

It's placed around the surah's content in [`src/app/quran/surah/[id]/page.tsx#L71-L85`](../../src/app/quran/surah/%5Bid%5D/page.tsx#L71-L85):

```tsx
<VersePlayerProvider chapterNumber={chapterNumber} versesCount={chapter.verses_count}>
  {mode === "mushaf" ? <MushafView ... /> : <AyahView ... />}
  <VersePlayerBar />
</VersePlayerProvider>
```

and read in `VerseDisplay`, `MushafView`, `VersePlayerBar`, `VerseReciterDropdown`, `MushafPlayButton` and more (run `grep -rn "useVersePlayer()" src`).

```mermaid
flowchart TD
    SP["SurahPage (server)"] --> VPP["VersePlayerProvider<br/>owns the audio player"]
    VPP --> AV["AyahView"]
    AV --> VD["VerseDisplay × N<br/>useVersePlayer(): highlight if playing"]
    VD --> VPB["VersePlayButton<br/>useVersePlayer(): play(key)"]
    VPP --> BAR["VersePlayerBar<br/>useVersePlayer(): pause, skip, settings"]
    VPP -. "context: no props needed in between" .-> VD
    VPP -. context .-> VPB
    VPP -. context .-> BAR
```

### In Quran Arena: authentication

[`src/lib/hooks/useAuth.ts`](../../src/lib/hooks/useAuth.ts) is the same pattern for the signed-in user, with more going on. Read the doc comment at [L45-L49](../../src/lib/hooks/useAuth.ts#L45-L49): originally every `useAuth()` call fetched the session itself, so one page load fired several identical requests that raced to refresh the same token (an issue the team logged as "audit H2"). The fix moved the state into one `AuthProvider`, so all 12 files that call `useAuth()` share one copy.

Walk through it:

- [L51-L59](../../src/lib/hooks/useAuth.ts#L51-L59): one `useState` holding the auth state, starting with `loading: true`.
- [L61-L95](../../src/lib/hooks/useAuth.ts#L61-L95): `loadSession`, a `useCallback` that fetches `/api/auth/qf/session`. If the user isn't signed in, it fetches a guest identity instead. On any failure, it returns a payload marked `unavailable` instead of throwing.
- [L100](../../src/lib/hooks/useAuth.ts#L100): `createSingleFlight(loadSession)` from [`src/lib/auth-refresh.ts`](../../src/lib/auth-refresh.ts) makes sure at most one session request is in flight; extra triggers share it. `useMemo` keeps that object stable.
- [L105-L124](../../src/lib/hooks/useAuth.ts#L105-L124): `apply` writes a payload into state. A ref, `answered`, remembers whether a read has ever succeeded, so a temporary outage after that doesn't flip a signed-in page to "signed out".
- [L133-L138](../../src/lib/hooks/useAuth.ts#L133-L138): an effect re-reads the session on every client-side navigation (`pathname` changes).
- [L141-L159](../../src/lib/hooks/useAuth.ts#L141-L159): an effect re-reads when the tab regains focus or becomes visible, and when another tab clears storage. The cleanup removes all three listeners.
- [L175-L176](../../src/lib/hooks/useAuth.ts#L175-L176): the context value is built with `useMemo`, so consumers only re-render when the state or the functions actually change.
- [L179-L183](../../src/lib/hooks/useAuth.ts#L179-L183): the guarded `useAuth()` hook.

This file uses every hook in this module. If you can explain each line of it, you understand React state management well.

### Where the providers sit

[`src/app/providers.tsx`](../../src/app/providers.tsx) wraps the whole app (it's rendered by `layout.tsx`):

```tsx
{publicPage
  ? <AuthProvider>{children}</AuthProvider>
  : <PrivacyGate><AuthProvider><AudioProvider>{children}<AudioPlayerBar /></AudioProvider></AuthProvider></PrivacyGate>}
```

Order matters: a component can only read providers *above* it. The comment explains why `AuthProvider` sits *inside* `PrivacyGate`: the session is only fetched once the gate decides to show the app. Legal pages (`/privacy`, `/terms`...) skip the gate so they're always readable.

## Exercises

**3.4.1** Extract the stopwatch from exercise 3.3.1 into a `useStopwatch()` custom hook returning `{ seconds, running, start, stop, reset }`. Render two stopwatches on the scratch page and confirm they're independent. Why are they?

**3.4.2** Make a `ScoreContext` with a provider that holds `scores: Record<string, number>` and an `addPoints(playerId, n)` action, plus a guarded `useScores()` hook. Use it from two sibling components: one shows the scores, one has buttons that add points. Then call `useScores()` from a component outside the provider and read the error.

**3.4.3** In your `ScoreContext` provider, put `console.log("consumer render")` in a consumer. Build the value object without `useMemo`, then with it, and add an unrelated state to the provider (e.g. a counter button). Compare how often consumers re-render.

**3.4.4** Trace `useAuth` in the app: open `/play` signed out, with the Network tab open. Which requests does `AuthProvider` send, in what order? Click into another tab and back. What's sent? Match each request to a line in [`src/lib/hooks/useAuth.ts`](../../src/lib/hooks/useAuth.ts).

**3.4.5** Read [`src/lib/auth-refresh.ts`](../../src/lib/auth-refresh.ts), `createSingleFlight`. In plain English, what's the difference between `join()` and `fresh()`? When does `useAuth` use each? Why would calling `join()` right after signing in be wrong?

---

Next: [3.5 Rendering, performance and styling](05-rendering-performance-styling.md)
