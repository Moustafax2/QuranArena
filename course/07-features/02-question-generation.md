# 7.2 Question generation

Every multiplayer game starts with a list of questions built on the server by [`src/lib/game/question-generator.ts`](../../src/lib/game/question-generator.ts), the largest file in `src/lib/game/` (647 lines). This lesson reads it as an algorithm: inputs, data fetching, the randomness, each game mode's rules, and the one serious flaw in how the questions reach players.

## Inputs and output

```ts
export async function generateQuestions(
  numRounds: number,
  gameModes: string[],                     // e.g. ["multiple-choice", "trivia"]
  distributionSettings: QuestionDistributionSettings | number[] | null = null
): Promise<GeneratedQuestion[]>
```

`distributionSettings` is the room's scope: the whole Quran, chosen juz, or chosen surahs ([`RoomSettings` in types.ts L567-L574](../../src/lib/supabase/types.ts#L567-L574)). The `number[]` alternative is a legacy shape (a bare list of surahs) still accepted at L563-L565. Each `GeneratedQuestion` ([L24-L34](../../src/lib/game/question-generator.ts#L24-L34)) has a prompt, the correct answer, up to four `options`, and the mode.

The caller is the multiplayer start route ([`start-game/route.ts` L55](../../src/app/api/multiplayer/start-game/route.ts#L55)), which passes the result to the `start-game` Edge Function, which stores every round in `game_rounds` in one transaction (`mp_start_game`, lesson 5.5).

## The algorithm

```mermaid
flowchart TD
    A["numRounds, modes, scope"] --> B["roundModes: modes repeated<br/>round-robin (L557-L560)"]
    B --> C["distribution groups: one per<br/>chosen juz or surah (L261)"]
    C --> D["buildEvenSequence: spread rounds<br/>evenly over groups (L283)"]
    D --> E["fetch each needed group's verses<br/>in parallel (L574-L586)"]
    E --> F{"for each round"}
    F -->|trivia| G["next question from the<br/>static trivia bank"]
    F -->|other| H["buildQuestionForGroup(target group),<br/>then other groups as fallback"]
    H --> I["mode rules: MC, buzzer,<br/>fill-in-blank, word-meaning"]
    G & I --> J["GeneratedQuestion[]"]
```

### Spreading rounds over the scope

If a room picks juz 29 and 30 and 10 rounds, the questions should come from both juz roughly equally, not 9 from one. [`buildEvenSequence` L283-L292](../../src/lib/game/question-generator.ts#L283-L292):

```ts
while (sequence.length < count) {
  sequence.push(...shuffle(items).slice(0, count - sequence.length));
}
```

Each pass adds every group once, in random order, until there are enough. With 2 groups and 5 rounds you get something like `[30, 29, 29, 30, 30]`: never more than one apart in count. Only the groups actually in the sequence are fetched (`groupsToFetch`, L568), so choosing "all 30 juz" for a 10-round game fetches 10 juz, not 30.

### Fetching

The generator fetches from the **public** `api.quran.com/api/v4` (L5, L71-L97), not the QF content API that the reader uses (lesson 7.1), with `per_page=300` and `next: { revalidate: 3600 }`. Whole juz are fetched with `Promise.all` over pages, like the reader. Word-by-word data (needed only for word-meaning rounds) roughly multiplies the response size, so it's requested only when that mode is selected (`needsWordData`, L569).

### Randomness done right, and done wrong

[`shuffle` L180-L187](../../src/lib/game/question-generator.ts#L180-L187) is the **Fisher-Yates** shuffle:

```ts
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];                       // copy: never mutate the input
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(0, i + 1);            // 0 <= j <= i
    [a[i], a[j]] = [a[j], a[i]];            // swap by destructuring
  }
  return a;
}
```

Walking from the end, each position gets a uniformly random element from those not yet placed. Every permutation is equally likely, in O(n).

Now compare [`pickTriviaQuestions` in `src/lib/data/trivia-questions.ts` L19-L22](../../src/lib/data/trivia-questions.ts#L19-L22):

```ts
const shuffled = [...TRIVIA_QUESTIONS].sort(() => Math.random() - 0.5);
```

This is the popular "random comparator" shuffle, and it is **biased**. A sort algorithm assumes its comparator is consistent (if a < b now, a < b later); a random one breaks that assumption, and the resulting distribution depends on the engine's sort algorithm. Items tend to stay near their starting positions, so trivia questions early in the bank show up more often. Exercise 7.2.2 has you measure it.

`Math.random()` is fine for both: game questions aren't secrets. (Contrast with `crypto.getRandomValues` for tokens, lesson 6.4.)

## The game modes

### Multiple choice and buzzer: "what's the next verse?"

`buildQuestionForGroup` (L479-L550). The prompt is a verse; the answer is **the next verse in the same surah**. `candidateIndexesForMode` (L428-L454) pre-filters prompts that have a same-surah successor (`hasSameSurahNextVerse`), so the last verse of a surah is never a prompt, and prefers prompts not used yet in this game (`usedPrompts`). Distractors (L456-L477) are three other verses from the same group first, then other fetched groups.

Buzzer mode uses the same prompt and answer with no options: the first player to buzz answers out loud, which the database records as a buzzer press (lesson 7.3).

### Fill in the blank

[`makeFillInBlankQuestion` L322-L367](../../src/lib/game/question-generator.ts#L322-L367) splits the verse on whitespace, blanks one word (never the first: `randInt(1, ...)`), and takes distractor words longer than two letters from other verses. Note `text_uthmani.split(/\s+/)`: Uthmani script separates words with spaces, but it also has standalone marks (like the small high signs) that can appear as their own "word." The `w.length > 2` filter on distractors partly guards against picking one; the blanked word itself has no such filter (exercise 7.2.4).

### Word meaning

[`makeWordMeaningQuestion` L369-L420](../../src/lib/game/question-generator.ts#L369-L420) shows one Arabic word and asks for its English meaning. `isContentMeaning` (L314-L320) skips function words ("and", "the", "of", ...), anything under 3 characters, and footnote numbers like `(1)`, so the question is about a meaningful word. Distractor meanings are deduplicated case-insensitively with a `Set` so two options never read the same.

### Trivia

Static questions from `src/lib/data/trivia-questions.json`, no API needed (L599-L619).

## The flaw: options give away the answer

Look at what each option's `verse_key` is:

| Mode | Correct option's key | Wrong options' keys |
|---|---|---|
| multiple choice | the real next verse, e.g. `2:256` for prompt `2:255` | other real verses |
| fill in the blank | `fill:2:255:3` | `fill:wrong0:2:255`, `fill:wrong1:2:255`, ... |
| word meaning | `meaning:2:255:4` | `meaning:wrong0:2:255:4`, ... |

Those keys are stored in `game_rounds.options` and, while the round is open, sent to every player by the state route ([`state/route.ts` L67-L69](../../src/app/api/multiplayer/state/route.ts#L67-L69)). The route is careful to withhold `correct_verse_key` until the round ends (L71, and the comment at L59: "never send ... active answer keys"). But the options themselves encode it:

- In fill-in-blank and word-meaning, the wrong options literally contain the word `wrong`.
- In multiple choice, the correct key is always the prompt's chapter with verse number + 1, and the prompt key is sent too.

Anyone who opens DevTools → Network during a game can win every round. It's the classic mistake of **trusting the client with data it shouldn't see**, and it's invisible in the UI, which shows only the option text. The fix belongs on the server: give options opaque ids (random per round, or `0`-`3`), store the mapping server-side, and compare the submitted id in `mp_submit_answer`. Module 09 lists it as a capstone option.

This is the most important lesson in this module: **the server's security boundary is the JSON it sends, not what the UI displays.**

## Dead code

Two things in this area aren't used:

- [`src/app/api/game/question/route.ts`](../../src/app/api/game/question/route.ts) generates single questions for a solo mode, but nothing calls it (`grep -rn "/api/game/question" src` finds only the route itself).
- `supabase/functions/_shared/question-generator.ts` is an older copy of the generator; no Edge Function imports it, since generation moved to Next.js (see the comment in `start-game/route.ts` L21).

Dead code costs reading time and, in the route's case, attack surface: it's still a public endpoint that triggers several QF requests per call. Deleting it is a reasonable first PR.

## Exercises

**7.2.1** In `misc/course-playground/shuffle.ts`, copy `shuffle` and `randInt`. Shuffle `[1, 2, 3]` 60,000 times and count each of the 6 permutations. Are they about 10,000 each?

**7.2.2** Do the same with `[...arr].sort(() => Math.random() - 0.5)`, for an array of 5 items, counting how often item `0` ends up first. What would a fair shuffle give? What do you get in Node?

**7.2.3** Trace `generateQuestions(5, ["multiple-choice", "trivia"], { scope: "juz", juz_filter: [30] })` by hand: what's `roundModes`, `nonTriviaCount`, `groupSequence`, and how many HTTP requests are made?

**7.2.4** Can a fill-in-blank question blank a word that isn't really a word (a standalone pause mark)? Find a verse in juz 30 where that happens, using the API in your browser (`https://api.quran.com/api/v4/verses/by_key/78:1?fields=text_uthmani`). Propose a filter.

**7.2.5** Start a local game (Module 00 setup), open DevTools → Network, and find a `state` response during an open round. Identify the correct answer from the options alone, for each mode you can.

**7.2.6** Design the opaque-option fix in detail: what changes in `question-generator.ts`, `toRoundRows`, the `game_rounds` table (new migration?), `mp_submit_answer`, the state route and the client? Which existing tests would need updating?

---

Next: [7.3 Multiplayer end to end](03-multiplayer.md)
