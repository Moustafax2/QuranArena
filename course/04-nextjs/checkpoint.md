# Module 04 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** Which URL does each file serve, if any? `src/app/quran/bookmarks/page.tsx`, `src/app/login/LoginPageClient.tsx`, `src/app/api/social/invitations/[id]/accept/route.ts`.

**2.** In `src/app/quran/surah/[id]/page.tsx`, what is the type of `id` after `const { id } = await params;`, and why?

**3.** A teammate adds `useState` to `src/app/quran/page.tsx` and gets an error. Why? Give two ways to fix it.

**4.** A client component imports a helper from `src/lib/quran/client.ts`. What happens, and why is that a good thing?

**5.** Which of these environment variables could a visitor read from the site's JavaScript: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `QF_SESSION_SECRET`? What would happen if someone renamed the service-role key to `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`?

**6.** Explain what `fetch(url, { next: { revalidate: 3600 } })` does on the server. Give one kind of data in the repo that uses it and one that must never use it.

**7.** Why do `src/app/dev/auth/page.tsx` and `src/app/quran/settings/page.tsx` call `notFound()` when dev auth is disabled, instead of rendering "This page is disabled"?

**8.** List the four steps of a typical route handler in the repo, with the status code for each failure.

**9.** In `GET /api/flashcards/preferences`, the user id in the database query comes from `session.player_id`. Why not from a `?userId=` query parameter?

**10.** What is the cookie carrier (`new NextResponse()` at the top of a route) for?

**11.** `proxy.ts` rejects a `POST` without a matching `Origin` header. What attack does that block, and why can't the attacker just set the header?

**12.** The Hans Wehr route works locally but would fail on Vercel without one line in `next.config.ts`. Which line, and why?
