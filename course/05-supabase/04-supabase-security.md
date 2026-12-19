# 5.4 Supabase: keys, roles, grants and RLS

This lesson is about **who can do what** to the database, which is where most real-world data leaks happen. It explains one of the most important changes in the repo's history: migration 012.

## Concept: what Supabase adds to Postgres

Supabase is hosted PostgreSQL plus services around it. The one that matters here is **PostgREST**: it automatically turns every table and function in the `public` schema into a REST API. `GET https://<project>.supabase.co/rest/v1/players?select=display_name` returns rows from `players`, without anyone writing a backend.

That's powerful, and dangerous: the API is reachable from the whole internet. What stops a stranger from reading or deleting everything? Two things: **keys** (which identify a role) and **Postgres permissions** for that role.

## Concept: keys and roles

Every request to Supabase carries a key, and each key maps to a Postgres **role**:

| Key | Role | Meant for | Can do |
|---|---|---|---|
| anon key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) | `anon` | browsers; it's public by design | whatever `anon` has been **granted** |
| a signed-in Supabase Auth user's token | `authenticated` | browsers, after Supabase sign-in | whatever `authenticated` has been granted, filtered by RLS |
| service-role key (`SUPABASE_SERVICE_ROLE_KEY`) | `service_role` | **servers only** | everything; it **bypasses row-level security** |

The anon key is meant to be public: it's in the browser bundle of any app that uses Supabase from the browser. So the *entire* security of such an app rests on the permissions given to `anon` and `authenticated`.

## Concept: grants

Postgres permissions are given with `grant` and taken away with `revoke`:

```sql
grant select on players to anon;                       -- anon may read players
grant select (id, display_name) on players to anon;   -- only these columns
revoke all on players from anon;                       -- nothing at all
grant execute on function export_player_data(uuid) to service_role;
```

Without the right grant, a query fails with `permission denied`, no matter what else is configured. Try it in the practice database (one statement at a time):

```sql
set role anon;
select * from players;          -- ERROR: permission denied for table players
reset role;
set role service_role;
select count(*) from players;   -- works
reset role;
```

`set role` makes your session act as that role, which is exactly what PostgREST does with each request's key.

## Concept: row-level security (RLS)

Grants work per table or column. **RLS** works per *row*. Once a table has `enable row level security`, a role that isn't exempt sees **only rows matching a policy**:

```sql
-- from 002_flashcard_schema.sql (later dropped by 012)
alter table user_flashcards enable row level security;
create policy "user_flashcards_read" on user_flashcards
  for select using (auth.uid() = user_id);
```

`auth.uid()` returns the id of the user in the request's Supabase Auth token. So with this policy, a signed-in user querying `user_flashcards` through the public API would only see their own cards. This is the standard Supabase architecture: browsers talk to the database directly, and RLS policies keep each user in their own rows.

```mermaid
flowchart LR
    subgraph Standard["Standard Supabase app"]
        B1["Browser + anon key<br/>+ Supabase Auth token"] --> P1["PostgREST"] --> R1{"Grants + RLS<br/>auth.uid() = user_id"} --> T1[("tables")]
    end
    subgraph QA["Quran Arena after migration 012"]
        B2["Browser"] --> S2["Next.js route handler<br/>checks the QF session"] --> K2["service-role key"] --> P2["PostgREST"] --> T2[("tables")]
        B3["Browser + anon key"] -. "no grants: denied" .-x P2
    end
```

## The problem: these policies couldn't work here

Quran Arena **doesn't use Supabase Auth**. Users sign in with Quran Foundation (Module 06), and the app keeps its own encrypted session cookie. Supabase never knows who the user is, so `auth.uid()` is always `null`, and every `auth.uid() = user_id` policy matches nothing.

Meanwhile, some policies didn't depend on `auth.uid()` at all. Migration 001 had:

```sql
create policy "players_read" on players for select using (true);
create policy "rooms_read" on rooms for select using (true);
create policy "round_answers_read" on round_answers for select using (true);
```

`using (true)` means *every row, for everyone*. Combined with Supabase's default grants to `anon`, anyone holding the public anon key could have read every player row (including, once 0021 added it, `qf_email`), every room, and every answer, straight from the REST API. And `game_rounds` stored the correct answers.

The fix happened in three steps, each a migration:

1. **009**: revoked table-wide `select` on `players` from the public roles, and granted only safe columns: `grant select (id, display_name, avatar_url, total_points, total_wins, created_at) on players to anon, authenticated;`. The comment says why: *"Table-wide SELECT would otherwise expose QF email, identity and login metadata through REST."*
2. **010**: moved all multiplayer reads behind the app server, revoking the multiplayer tables and even those safe `players` columns from the public roles.
3. **012**: closed everything. Read its header comment in [`012_revoke_client_grants.sql`](../../supabase/migrations/012_revoke_client_grants.sql), the best-commented file in the repo. In short:
   - `anon` and `authenticated` lose **every** privilege on every table and sequence;
   - nobody but `service_role` may execute the app's functions;
   - the legacy `auth.uid()` policies are dropped (they could never match);
   - **RLS stays enabled** as a safety net: if someone grants a table to `anon` by mistake later, RLS with no policies still shows zero rows;
   - default privileges change, so tables created in future migrations aren't automatically granted to the public roles.

   The `do $$ ... $$` block loops over the system catalog (`pg_proc`) to revoke every function, including ones added by later migrations, instead of listing them by hand. That's why it calls itself idempotent and order-independent.

The resulting architecture: **the browser never talks to the database.** All access goes through route handlers (which check the Quran Foundation session) or Edge Functions (which check a shared server secret), both using the service-role key. The database's own permissions guarantee the public key is useless.

The trade-off: every data feature needs a route handler, and authorisation logic lives in TypeScript instead of SQL policies. In return there's one consistent place to check identity, and no way for a missing policy to leak data.

## Concept: the service-role key is the crown jewels

Since `service_role` bypasses RLS and holds every grant, **whoever has that key owns the database**. In this repo it's:

- read only in [`src/lib/supabase/env.ts`](../../src/lib/supabase/env.ts) via `process.env.SUPABASE_SERVICE_ROLE_KEY` (no `NEXT_PUBLIC_` prefix, Module 04),
- used only by [`src/lib/supabase/admin.ts`](../../src/lib/supabase/admin.ts), which starts with `import "server-only"`,
- configured in the Edge Functions' secrets on Supabase.

Never log it, never put it in client code, never paste it into an issue or a chat.

Note that [`src/lib/supabase/client.ts`](../../src/lib/supabase/client.ts) (a browser client with the anon key) and [`src/lib/supabase/server.ts`](../../src/lib/supabase/server.ts) (a cookie-based server client) still exist from the hackathon, but nothing imports them any more (`grep -rn "lib/supabase/client\|lib/supabase/server" src` finds nothing). After 012 they couldn't read anything anyway. They're candidates for deletion.

## Using the database from code: supabase-js

The app uses the `@supabase/supabase-js` client, which builds PostgREST requests with a chainable API. The admin client, [`src/lib/supabase/admin.ts`](../../src/lib/supabase/admin.ts):

```ts
export function createAdminSupabaseClient() {
  const { url, serviceRoleKey } = getSupabaseAdminConfig();
  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },   // a server has no user session to keep
  });
}
```

`createClient<Database>` is generic over the schema types (lesson 2.3), so table names, columns and results are typed.

The query builder maps directly onto SQL:

| supabase-js | SQL |
|---|---|
| `.from("players").select("id, display_name")` | `select id, display_name from players` |
| `.eq("user_id", id)` | `where user_id = id` |
| `.in("word_id", ids)` | `where word_id in (...)` |
| `.order("created_at", { ascending: true })` | `order by created_at asc` |
| `.range(0, 999)` | `limit 1000 offset 0` |
| `.single()` / `.maybeSingle()` | expect exactly one row / zero or one |
| `.insert(row)`, `.update(patch)`, `.upsert(row)`, `.delete()` | `insert`, `update`, `insert ... on conflict do update`, `delete` |
| `.rpc("export_player_data", { target_player: id })` | `select export_player_data(id)` |

Every call returns `{ data, error }` instead of throwing. **Always check `error`.** The routes do: `if (error) throw error;` or return a 500.

[`src/app/api/multiplayer/state/route.ts#L24-L36`](../../src/app/api/multiplayer/state/route.ts#L24-L36) shows typical reads with `.eq(...).maybeSingle()`.

### The silent 1,000-row cap

PostgREST returns at most `max_rows` rows per request (1,000, set in [`supabase/config.toml`](../../supabase/config.toml) and on hosted Supabase), **and doesn't tell you when it cut the result short**. A user with 1,500 flashcards would silently get 1,000. That was audit finding M4.

[`src/lib/supabase/paging.ts`](../../src/lib/supabase/paging.ts) fixes it with two helpers. `fetchAllPages` requests ranges of 1,000 until a page comes back short; `fetchInChunks` splits long `.in()` lists, because every id goes into the URL. [`src/app/api/flashcards/cards/route.ts#L49-L57`](../../src/app/api/flashcards/cards/route.ts#L49-L57) uses it to load a whole deck, ordering by `created_at` *and then `id`*, because paging over a non-unique order can skip or repeat rows between pages (the comment in `paging.ts` explains this).

## Exercises

**5.4.1** In the practice database, check what each role can do:

```sql
select has_table_privilege('anon', 'players', 'select'),
       has_table_privilege('service_role', 'players', 'select'),
       has_function_privilege('anon', 'export_player_data(uuid)', 'execute'),
       has_function_privilege('service_role', 'export_player_data(uuid)', 'execute');
```

Explain each result by pointing to the migration line responsible.

**5.4.2** Rebuild the vulnerable state: run `node course/05-supabase/tools/db.mjs --upto 0071`, insert a player with an email in `qf_email`, then `set role anon; select qf_email from players;`. What do you get? Now run with `--upto 009` and try again. Then with all migrations.

**5.4.3** Explain in your own words why the `auth.uid()` policies in 001 and 002 never protected anything in this app, and why the `using (true)` ones were actively harmful.

**5.4.4** Translate these supabase-js calls into SQL:
- `admin.from("room_players").select("status").eq("room_id", roomId).eq("player_id", playerId).maybeSingle()`
- `supabase.from("user_preferences").upsert({ user_id: id, auto_audio: true })`

**5.4.5** Find a route that reads a list from the database without `fetchAllPages`. Could that list ever exceed 1,000 rows? Is that a bug, or bounded by design? (Try `grep -rn "\.from(" src/app/api src/lib | grep -v paging`.)

**5.4.6** Write down every place the service-role key can be used (a file, a function, or a deployed service). How many people or machines need it?

---

Next: [5.5 Functions, transactions and race conditions](05-functions-transactions.md)
