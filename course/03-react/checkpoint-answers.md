# Module 03 checkpoint answers

**1.** (a) The component function runs from scratch on every render, so `let count = 0` resets each time. (b) Changing a normal variable doesn't tell React to re-render, so the screen wouldn't update anyway. `useState` keeps the value between renders and triggers a re-render when set. (Lesson 3.2)

**2.**
- `onClick={removeFriend(friend.id)}` *calls* the function during render and passes its result. Use `onClick={() => removeFriend(friend.id)}`. (3.2)
- When `results.length` is `0`, React renders "0". Use `results.length > 0 && ...`. (3.5)
- Index keys on a filterable list attach state to the wrong item when the order changes. Use `key={s.id}`. (3.5)

**3.** It mutates and returns the same array, so `Object.is(prev, next)` is true and React skips the re-render. Return a new array: `setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])`. (3.2)

**4.** Don't store it. Derive it during render: `const total = items.reduce(...)`, wrapped in `useMemo` only if it's expensive. Duplicated state can drift out of sync and costs an extra render. (3.2, 3.3)

**5.** The play page also needs the selection (to send `invitees` when creating the room), so the state is lifted to the closest common owner. The picker owns only what nothing else needs (`query`, `results`). (3.2)

**6.** After the first render, it starts an interval. Whenever `gameId` changes, the cleanup clears the old interval and the effect starts a new one. When the component unmounts, the cleanup clears it. (In development, Strict Mode also runs effect, cleanup, effect once on mount.) (3.3)

**7.** A race condition. The repo prevents it with an `AbortController` aborted in the cleanup (`UserInvitePicker`) and with a `cancelled` flag checked before setting state (`useRoom`, `useGame`). (3.3)

**8.** When the component must remember a value between renders but changing it shouldn't re-render: the `HTMLAudioElement` in `useAudioPlayer`, the debounce timer id in `SearchBar`, the `lastRound`/`shownResult` flags in `useGame`, the `answered` flag in `useAuth`. (3.3)

**9.** A `null` context means the hook is used outside its provider, which is a programming mistake. Throwing gives a clear message immediately, and it narrows the return type so every caller gets a non-null value without checking. (3.4)

**10.** When a rematch creates a new game, `gameId` changes, so React unmounts the old `GameInProgress` and mounts a fresh one, resetting all its internal state (selected answer, timers, results). (3.5)

**11.** Tailwind generates CSS only for class names it finds written out in full in the source. A constructed name like `bg-${color}-500` never appears, so no CSS is generated for it. Use a lookup of complete class strings. (3.5)

**12.** A new object would be created on every render of `AuthProvider`, so every component that calls `useAuth()` (12 files) would re-render whenever the provider re-renders, even if nothing about auth changed. (3.4)

Score: 10 or more, move on to Module 04. Below 9, reread the lessons named next to the ones you missed.
