# Module 05 checkpoint

Answers: [checkpoint-answers.md](checkpoint-answers.md).

**1.** Write SQL for: the display names of the 5 players with the most `total_wins`, excluding guests.

**2.** What's the difference between `where quran_foundation_uid = null` and `where quran_foundation_uid is null`? Which one finds guests?

**3.** Name the constraint that makes each of these impossible: (a) two answers from one player in one round, (b) a review with rating 7, (c) a flashcard for a word that isn't in the dictionary, (d) the friendship (Y, X) existing alongside (X, Y).

**4.** Why must you never edit `002_flashcard_schema.sql` today, even to fix a typo in a check constraint? What do you do instead?

**5.** Why does `0021_qf_user_profile_fields.sql` run before `002_flashcard_schema.sql`?

**6.** The anon key is public. After migration 012, what can someone do with it against the Quran Arena database, and why?

**7.** Why did the `auth.uid() = user_id` policies never protect anything in this app?

**8.** Give two reasons the service-role key must only ever exist on servers.

**9.** A route loads a user's review history with one `.select()` and no paging. The user has 4,000 reviews. What do they get, and what tells them something's wrong?

**10.** Explain the race in this pseudo-code and how migration 014's approach prevents it.

```
round = read round
if round.ended_at is null:
    add points for this round
    set round.ended_at = now
```

**11.** What does `select ... for update` do in `mp_join_room`, and what bug would happen without it?

**12.** Why are the multiplayer functions `security definer` with `set search_path = public, pg_temp`?

**13.** What does "the whole function runs in one transaction" guarantee for `delete_player_data`?
