// A local, in-memory copy of the Quran Arena database for the course.
//
// It starts PostgreSQL inside Node (PGlite, no Docker needed), creates the
// roles Supabase provides, applies every file in supabase/migrations in the
// order Supabase would, and then lets you type SQL.
//
// Setup (once). This installs PGlite in the git-ignored playground folder, so
// the app's package.json is not touched:
//   npm install --prefix misc/course-playground @electric-sql/pglite
//
// Run from the repo root:
//   node course/05-supabase/tools/db.mjs                 interactive SQL prompt
//   node course/05-supabase/tools/db.mjs file.sql        run a file, print results
//   node course/05-supabase/tools/db.mjs --upto 004      apply migrations up to 004 only
//
// The database lives in memory and disappears when the script ends.

import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const root = process.cwd();
const require = createRequire(join(root, "misc/course-playground/package.json"));
let PGlite;
try {
  ({ PGlite } = await import(require.resolve("@electric-sql/pglite")));
} catch {
  console.error("PGlite is not installed. Run:\n  npm install --prefix misc/course-playground @electric-sql/pglite");
  process.exit(1);
}

const args = process.argv.slice(2);
const uptoIndex = args.indexOf("--upto");
const upto = uptoIndex >= 0 ? args[uptoIndex + 1] : null;
const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--upto");

const db = new PGlite();

// What a hosted Supabase project already has before the app's migrations run.
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema if not exists auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

// Supabase applies migrations in file-name order (plain string sort).
const dir = resolve(root, "supabase/migrations");
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
for (const name of migrations) {
  if (upto && name > upto && !name.startsWith(upto)) break;
  try {
    await db.exec(readFileSync(join(dir, name), "utf8"));
    console.log(`applied ${name}`);
  } catch (error) {
    console.error(`FAILED ${name}: ${error.message}`);
    process.exit(1);
  }
}

async function run(sql) {
  try {
    const results = await db.exec(sql);
    for (const result of results) {
      if (result.fields.length > 0) {
        // Show jsonb values and dates as text instead of [Object].
        const rows = result.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) =>
          [k, v instanceof Date ? v.toISOString() : v !== null && typeof v === "object" ? JSON.stringify(v) : v])));
        console.table(rows);
      }
    }
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
  }
}

if (file) {
  await run(readFileSync(resolve(file), "utf8"));
  await db.close();
} else {
  console.log("\nType SQL ending with ; and press Enter. \\d lists tables, \\d name describes one, \\q quits.\n");
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "quranarena=# " });
  let buffer = "";
  rl.prompt();
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!buffer && trimmed === "\\q") return rl.close();
    if (!buffer && trimmed === "\\d") {
      await run("select table_name from information_schema.tables where table_schema = 'public' order by 1;");
    } else if (!buffer && trimmed.startsWith("\\d ")) {
      const table = trimmed.slice(3).replace(/'/g, "''");
      await run(`select column_name, data_type, is_nullable, column_default from information_schema.columns
        where table_schema = 'public' and table_name = '${table}' order by ordinal_position;`);
    } else {
      buffer += line + "\n";
      if (trimmed.endsWith(";")) {
        rl.pause();
        await run(buffer);
        buffer = "";
        rl.resume();
      }
    }
    rl.prompt();
  });
  rl.on("close", async () => { await db.close(); process.exit(0); });
}
