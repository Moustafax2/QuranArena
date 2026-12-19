# Module 07: Feature deep dives

Modules 01 to 06 taught the languages, the frameworks and the cross-cutting systems (database, auth, privacy). This module puts them together by following each **feature** of Quran Arena from the screen to the database and back. For each one you'll get a map, the data flow, the design decisions, and the weak spots: bugs, dead code, and places where a reviewer would push back.

By the end you should be able to answer, for any button in the app, "what happens when I click this?" down to the SQL.

```mermaid
flowchart LR
    subgraph Read["Read the Quran"]
        Q1["/quran pages"] --> Q2["lib/api/*<br/>QF content API"]
        Q1 --> Q3["verse player<br/>audio"]
        Q1 --> Q4["bookmarks<br/>QF user API"]
    end
    subgraph Play["Play"]
        P1["/play lobby"] --> P2["question-generator.ts"]
        P1 --> P3["multiplayer routes<br/>→ Edge Functions → SQL"]
    end
    subgraph Train["Train"]
        T1["flashcards<br/>intake, FSRS / SM-2, queue"]
        T2["memorization tester<br/>outbox"]
    end
    subgraph Social["Social and progress"]
        S1["friends, invitations"]
        S2["progress dashboard"]
    end
```

## Lessons

1. [Reading the Quran: content API, audio and bookmarks](01-quran-reader.md)
2. [Question generation](02-question-generation.md)
3. [Multiplayer end to end](03-multiplayer.md)
4. [Flashcards: lexicon, storage, queues and schedulers](04-flashcards.md)
5. [Memorization, progress, friends and dictionaries](05-memorization-progress-social.md)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

## How to study a feature

Each lesson follows the same method, which is the one you should use on any unfamiliar codebase:

1. **Find the entry points.** The page under `src/app/` and the API routes it calls (`grep -rn "fetch(\"/api/" src/app/<feature>`).
2. **Follow the data.** Route handler → `src/lib/` helper → database table or external API. Write down each hop.
3. **Find the state.** Where does each piece of data live (React state, localStorage, a cookie, a table), and who's the source of truth?
4. **Find the invariants.** What must always be true (one answer per player per round, a card's due date never past the maximum interval), and what code enforces it?
5. **Look for the edges.** Errors, retries, concurrency, time zones, empty states, old data.

Keep a notes file in `misc/course-playground/` per feature. You'll reuse them in the capstone.
