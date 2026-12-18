# Module 03 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** Why can't a component keep a counter in a normal `let count = 0` variable instead of `useState`? Give both reasons.

**2.** What's wrong with each line?

```tsx
<button onClick={removeFriend(friend.id)}>Remove</button>
{results.length && <ResultList results={results} />}
{surahs.map((s, i) => <SurahRow key={i} surah={s} />)}   // the list can be filtered
```

**3.** This toggle doesn't update the screen. Why, and how do you fix it?

```tsx
function toggle(id: number) {
  setSelected((prev) => { prev.push(id); return prev; });
}
```

**4.** A component stores `const [total, setTotal] = useState(0)` and updates it in an effect whenever `items` changes, to hold `items.reduce(...)`. What's a simpler, less bug-prone approach?

**5.** In `UserInvitePicker`, the picker receives `selectedUsers` and `onChange` as props instead of storing the selection itself. Why?

**6.** Describe exactly when this effect runs and when its cleanup runs.

```tsx
useEffect(() => {
  const id = setInterval(poll, 1000);
  return () => clearInterval(id);
}, [gameId]);
```

**7.** You type "ab" then "abc" quickly into a search box that fetches in an effect. The "ab" response arrives last and the list shows "ab" results. What's this called, and name two ways the repo prevents it.

**8.** When should you use `useRef` instead of `useState`? Give two examples from the repo.

**9.** Why does `useVersePlayer()` throw if the context is `null`, instead of just returning `null`?

**10.** What does `key={gameId}` on `<GameInProgress>` achieve in the multiplayer room page?

**11.** Why must you never write `` className={`bg-${color}-500`} `` with Tailwind?

**12.** `AuthProvider` builds its context value with `useMemo(() => ({ ...state, logout, refresh }), [state, logout, refresh])`. What would happen without the `useMemo`?
