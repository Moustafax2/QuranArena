# Module 05: Supabase, PostgreSQL and SQL

Everything Quran Arena remembers lives in one **PostgreSQL** database hosted by **Supabase**: players, rooms, games and answers, flashcards and reviews, friends, invitations, consent records. This module teaches SQL from zero on that real schema, then the parts of Postgres and Supabase the repo relies on for correctness and security: constraints, migrations, roles and grants, row-level security, functions, transactions and locks.

By the end you should be able to read every file in [`supabase/migrations/`](../../supabase/migrations/) and explain why each line is there.

```mermaid
flowchart LR
    subgraph Vercel["Next.js server"]
        R["Route handlers<br/>src/app/api/**"]
        A["createAdminSupabaseClient()<br/>service-role key"]
    end
    subgraph Supabase
        PR["PostgREST<br/>(auto REST API)"]
        EF["Edge Functions<br/>multiplayer"]
        PG[("PostgreSQL<br/>tables, functions,<br/>grants, RLS")]
        CR["pg_cron<br/>privacy cleanup every 15 min"]
    end
    B["Browser"] -. "anon key: no access<br/>(all grants revoked)" .-x PR
    R --> A --> PR --> PG
    R -- "secret header" --> EF -- "service role, rpc()" --> PR
    CR --> PG
```

The most important architectural fact, which you'll understand fully by lesson 5.4: **the browser never talks to the database.** Every read and write goes through the app's own server code, which uses the service-role key. The database is locked so that the public keys can do nothing at all.

## Lessons

1. [SQL from zero](01-sql-basics.md)
2. [The Quran Arena data model](02-data-model.md)
3. [Migrations: the schema's history](03-migrations.md)
4. [Supabase: keys, roles, grants and RLS](04-supabase-security.md)
5. [Functions, transactions and race conditions](05-functions-transactions.md)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

## Your practice database

You don't need Docker or a Supabase account for this module. The course includes a small tool, [`tools/db.mjs`](tools/db.mjs), that starts a real PostgreSQL inside Node (using PGlite), creates the roles Supabase provides, applies every migration in order, and gives you a SQL prompt.

```bash
# once: install PGlite in the git-ignored playground folder (package.json is not touched)
npm install --prefix misc/course-playground @electric-sql/pglite

# from the repo root
node course/05-supabase/tools/db.mjs
```

You'll see each migration applied, then a `quranarena=#` prompt. Type SQL ending in `;`. `\d` lists tables, `\d players` describes a table, `\q` quits. The database is in memory: every run starts fresh from the migrations, so you can't break anything. You can also run a file: `node course/05-supabase/tools/db.mjs my-queries.sql`.

Later in the module you'll use the real Supabase CLI too (lesson 5.3), which runs the full stack locally with Docker.
