# Project 1: Close the multiplayer answer leak

**Size:** L · **Layers:** question generator, Postgres, Edge Function, API route, React, tests · **Prerequisites:** 7.2, 7.3, 8.2

## The problem

During a round, the state route sends each option's `verse_key` to every player, and withholds `correct_verse_key` until the round ends ([state/route.ts L67-L71](../../src/app/api/multiplayer/state/route.ts#L67-L71)). The intent is clear: the browser shouldn't know the answer. But the option ids themselves give it away:

| Mode | Correct option's id | Wrong options' ids | How to win every time |
|---|---|---|---|
| Multiple choice ([L513-L516](../../src/lib/game/question-generator.ts#L513-L516)) | the verse after the prompt, e.g. `78:13` for prompt `78:12` | other real verse keys | pick the option whose id is prompt + 1 |
| Fill in the blank ([L348-L356](../../src/lib/game/question-generator.ts#L348-L356)) | `fill:78:12:3` | `fill:wrong0:78:12` ... | pick the one without `wrong` |
| Word meaning ([L402-L409](../../src/lib/game/question-generator.ts#L402-L409)) | `meaning:78:12:4` | `meaning:wrong0:78:12:4` ... | pick the one without `wrong` |
| Trivia ([L603-L615](../../src/lib/game/question-generator.ts#L603-L615)) | `trivia-x:1` (the index **before** shuffling) | `trivia-x:0`, `:2`, `:3` | pick `:1`: right 42 times out of 93 (45%), against a fair 25% |

Anyone who opens the browser's network tab, or writes a ten-line script, wins every multiplayer game. You proved it with a failing test in lesson 8.2 (`misc/course-playground/answer-leak.test.ts`).

## Why it isn't a one-line fix

The option id does four jobs today, and a fix has to keep all of them working:

```mermaid
flowchart LR
    G["generator<br/>builds options + correct_verse_key"] --> S["mp_start_game<br/>stores both in game_rounds"]
    S --> ST["state route<br/>sends options during the round"]
    ST --> UI["play page"]
    UI -->|"1. the answer the player sends"| SUB["mp_submit_answer<br/>p_answer_verse_key = correct_verse_key ?"]
    UI -->|"2. which mode this round is<br/>(prefix 'fill:' / 'meaning:')"| MODE["mode detection<br/>page.tsx L1229-L1232"]
    UI -->|"3. which option to colour green<br/>after the round"| RES["result view<br/>page.tsx L1500"]
    UI -->|"4. which verse to show<br/>in the post-game review"| REV["review<br/>page.tsx L101, L404-L415"]
```

1. **Scoring.** [`mp_submit_answer`](../../supabase/migrations/014_multiplayer_atomic_transitions.sql#L276) compares the submitted key to `correct_verse_key` with `=`.
2. **Mode detection.** The play page decides how to render a round by looking for `fill:` or `meaning:` prefixes in the option ids ([page.tsx L1229-L1232](../../src/app/play/[roomId]/page.tsx#L1229-L1232), and again for the review at [L404-L415](../../src/app/play/[roomId]/page.tsx#L404-L415) and [L447-L449](../../src/app/play/[roomId]/page.tsx#L447-L449)). It does this because the state route doesn't send `game_mode`, even though `game_rounds` has that column.
3. **Showing the result.** After the round, the option whose id equals `correct_verse_key` turns green ([L1500](../../src/app/play/[roomId]/page.tsx#L1500)).
4. **Post-game review.** `correct_verse_key` is parsed back into a real verse key to show the ayah ([L101](../../src/app/play/[roomId]/page.tsx#L101)).

If you only change the generator, scoring still works (both sides change together) but mode detection silently breaks: every fill-in-the-blank round renders as multiple choice.

## Decisions you have to make

**A. What does an option id look like?**
- Random per option (`crypto.randomUUID()`), or
- Positional after shuffling (`"a"`, `"b"`, `"c"`, `"d"`).

Both are opaque. Positional ids are shorter and easier to debug; random ids survive any future change to option order. Either way, the ids must not depend on which option is correct.

**B. Where does the real verse key go?**
The post-game review needs it. Options:
1. Keep `correct_verse_key` as the real verse key, add a new column `correct_option_id`, and score against that.
2. Make `correct_verse_key` hold the opaque id, and add a column for the real key.
3. Put the real key inside each option object (`{ id, text, verse_key }`) and strip it in the state route while the round is open.

Option 1 keeps the existing column's meaning, which matters because old games in the database already use it. Option 3 keeps the schema but puts the secret back in the same JSON that's sent to the client, so one forgotten strip re-opens the leak. Pick one and defend it in your design note.

**C. How do old rows keep working?**
`game_rounds` already holds finished games, and there may be a game running while you deploy. The scoring check has to handle rows that have no opaque ids yet. A common pattern:

```sql
v_is_correct := coalesce(p_answer = coalesce(v_correct_option_id, v_correct_key), false);
```

**D. Send `game_mode` from the state route** and switch the client to it. Then the prefix checks can go.

## Suggested plan

1. **Test first.** Move your 8.2 test into `src/lib/game/question-generator.test.ts`, restore `fetch` in a `finally`, add the stronger assertion from exercise 8.2.5 (all ids the same shape, none containing `wrong` or a verse key), and register it in `run-progress-tests.ts`. Add a trivia case that checks the correct id isn't predictable from the original index. It fails.
2. **Migration `018_...`** (never edit 014): add `correct_option_id text` to `game_rounds`; replace `mp_start_game` to store it from the round JSON; replace `mp_submit_answer` to compare against `coalesce(correct_option_id, correct_verse_key)`. Use `create or replace function` with the same signature. Check the grants on the replaced functions match migration 014.
3. **Generator:** give every option an opaque id after shuffling; return `correct_option_id`; keep `correct_verse_key` as the real key.
4. **Edge Function `start-game`:** it doesn't pass questions through as they are. [`toRoundRows` in _shared/multiplayer-rpc.ts L104-L118](../../supabase/functions/_shared/multiplayer-rpc.ts#L104-L118) copies a fixed list of fields, so a new `correct_option_id` is silently dropped until you add it there (and to `QuestionInput`). Notice also that it stores each option as a JSON **string** inside the array (L115), which is why the client's `parseStoredOptions` accepts both strings and objects. Leave that as it is unless you want a second migration.
5. **State route:** add `game_mode` to each round; send `correct_option_id` only when the round has ended (same rule as `correct_verse_key`).
6. **Client:** use `round.game_mode` for mode detection; compare against `correct_option_id ?? correct_verse_key` for the green option and the answer text; keep reading `correct_verse_key` for the review ayah.
7. **SQL test:** with `course/05-supabase/tools/db.mjs`, apply migrations up to 018, start a game with an opaque-id round, and check a submission by option id scores and a submission by verse key doesn't.

## Deploy order

The new client must not run against the old database, and the old client must keep working briefly against the new one:

1. Apply migration 018. Old app + new SQL: old rows have no `correct_option_id`, so `coalesce` falls back to `correct_verse_key`. Works.
2. Deploy the `start-game` Edge Function.
3. Deploy the app. New games use opaque ids from here on.

A game started by the old app and finished by the new client still works, because the client falls back to `correct_verse_key` too.

## Acceptance criteria

- [ ] The generator test fails on `main` and passes on your branch, for all four modes.
- [ ] During a round, nothing in the state response lets a script pick the right option better than chance. Check by hand in the network tab.
- [ ] Fill-in-the-blank and word-meaning rounds still render in their own layouts.
- [ ] Scoring, the green highlight, the answer text and the post-game review all work for a new game.
- [ ] A finished game from before the change still shows correctly in the review.
- [ ] `npm test`, `tsc`, lint and build pass.

## Reviewer questions

1. Why is the trivia leak weaker than the others, and why is it still a bug?
2. Why does the state route filter rounds by `started_at is not null`? What would leak without it?
3. Which of decision B's options did you pick, and what would make you switch?
4. If two players answer at the same instant, does anything in your change affect the row lock in `mp_submit_answer`?
5. Your migration replaces two functions. What happens to a call that arrives between the two `create or replace` statements? (Hint: is the migration one transaction?)
6. The old `/api/game/question` route and `supabase/functions/_shared/question-generator.ts` also build options. Do they need the fix, or should they be deleted? (See project 2.)
