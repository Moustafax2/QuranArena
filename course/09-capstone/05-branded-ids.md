# Project 5: Branded ids

**Size:** M · **Layers:** TypeScript types across `lib/`, routes and hooks · **Prerequisites:** 2.3, 2.5, 6.4

## The problem

Quran Arena has at least six kinds of id, and TypeScript sees all of them as `string`:

| Id | Example | Comes from |
|---|---|---|
| Player id | `3f2c...` (uuid) | `players.id`, our database |
| Quran Foundation subject | `qf-user-81...` | the OIDC `sub` claim, QF's system |
| Room id | uuid | `rooms.id` |
| Room code | `K7Q2XD` | `rooms.code`, typed by players |
| Game id, round id | uuid | `games.id`, `game_rounds.id` |
| Word id | `v_amana_001` | the lexicon |

Some functions take two different kinds side by side. From [`social/friends.ts`](../../src/lib/social/friends.ts):

```ts
export async function requestLocalFriend(playerId: string, targetQfSub: string)    // L254
export async function acceptLocalFriend(playerId: string, targetQfSub: string)     // L298
```

and from [`social/invitations.ts`](../../src/lib/social/invitations.ts):

```ts
export async function listIncomingInvitationsForQfUser(qfUserId: string)          // L165
export async function listOutgoingInvitationsForPlayer(playerId: string)          // L214
```

Call `requestLocalFriend(targetQfSub, playerId)` and it compiles. Call `listIncomingInvitationsForQfUser(player.id)` and it compiles. Both return wrong results or nothing, silently. The privacy work in Module 06 depends on never confusing "who is asking" with "who they named", so this isn't academic: lesson 6.4's rule "never trust a supplied player id" is easier to keep when the type system tells a resolved player id apart from any other string.

## The technique

A **branded type** is a string with an invisible tag that exists only at compile time:

```ts
declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type PlayerId = Brand<string, "PlayerId">;
export type QfSub = Brand<string, "QfSub">;
```

A plain `string` isn't assignable to `PlayerId`, and a `PlayerId` isn't assignable to `QfSub`. A `PlayerId` **is** still a `string`, so it works with every string function and with JSON. At run time nothing changes: there's no wrapper object, no cost.

The only way to make one is a function you control:

```ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePlayerId(value: unknown): PlayerId | null {
  return typeof value === "string" && UUID.test(value) ? (value as PlayerId) : null;
}
```

That's the one place `as` is allowed. Everywhere else, a `PlayerId` has to come from `parsePlayerId`, from `resolvePlayerId`, or from a database row you've typed.

## What to do

1. **Create `src/lib/ids.ts`** with `Brand`, the six id types, and a parser for each (uuid check for database ids; a format check for room codes and word ids; for `QfSub`, only "non-empty string from a verified ID token").
2. **Start at the sources of truth**, where ids enter the program:
   - [`resolvePlayerId`](../../src/lib/multiplayer/resolve-player.ts#L23-L25) and `resolvePlayerSession` return `PlayerId`.
   - The QF session's `sub` becomes `QfSub` where the ID token is verified (lesson 6.2).
   - Route params and bodies go through the parsers (pairs well with project 3b).
3. **Then change signatures** in `social/friends.ts`, `social/invitations.ts`, `progress/play-server.ts`, `privacy/consent.ts` and the multiplayer routes. Let `tsc` tell you every call site that needs updating. Each error is a place where an id's kind was implicit.
4. **Database rows.** [`supabase/types.ts`](../../src/lib/supabase/types.ts) is generated, so don't hand-edit it. Instead, brand at the boundary: a small function that maps a row to your own type with branded fields. Decide how far to go; the goal is the functions above, not every row in the app.
5. **Type tests.** Add a file with `// @ts-expect-error` lines that must fail to compile, run by `tsc`:

   ```ts
   declare const p: PlayerId; declare const q: QfSub;
   // @ts-expect-error a QF subject is not a player id
   requestLocalFriend(q, p);
   // @ts-expect-error a raw string is not a player id
   listOutgoingInvitationsForPlayer("3f2c0000-0000-0000-0000-000000000000");
   ```

   If someone later loosens a type back to `string`, these lines stop erroring and `tsc` fails on the unused directive.

## Acceptance criteria

- [ ] No function in `social/`, `privacy/` or `progress/` takes a bare `string` for an id.
- [ ] `as PlayerId` (and the other brands) appears only inside `ids.ts`.
- [ ] The type tests compile only because the expected errors happen.
- [ ] `npm test` passes; no runtime behaviour changed.

## Reviewer questions

1. Why does a branded type cost nothing at run time? What does `T & { readonly [brand]: B }` compile to?
2. Why `unique symbol` for the brand key rather than a property like `__brand: "PlayerId"`? (Think about what a JSON object from a client could contain.)
3. How is this different from a class `class PlayerId { constructor(readonly value: string) {} }`? Give one advantage of each.
4. Where did `tsc` find a call site you didn't expect? Was any of them an actual bug?
5. Should the brand carry validation ("this is a well-formed uuid") or authorization ("this is the caller's own id")? Can one type do both? Consider a `CallerPlayerId` that only `resolvePlayerId` can produce.
