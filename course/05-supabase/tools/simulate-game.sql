-- A two-player multiplayer game, played entirely in SQL through the same
-- functions the Edge Functions call (migration 014).
-- Run from the repo root:
--   node course/05-supabase/tools/db.mjs course/05-supabase/tools/simulate-game.sql

-- Two players with fixed ids so the rest of the script can refer to them.
insert into players (id, display_name, quran_foundation_uid) values
  ('00000000-0000-0000-0000-00000000000a', 'Host', 'qf-host'),
  ('00000000-0000-0000-0000-00000000000b', 'Guest', null);

-- The host creates a room (the create-room Edge Function does this insert)
-- and is its first member.
insert into rooms (id, code, host_id, game_mode, settings) values
  ('00000000-0000-0000-0000-000000000001', 'ABC123', '00000000-0000-0000-0000-00000000000a',
   'multiple-choice', '{"num_rounds": 2, "time_per_question": 30}');
insert into room_players (room_id, player_id) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a');

-- The guest joins with the share code (lower case on purpose: the function upper-cases it).
select mp_join_room('abc123', '00000000-0000-0000-0000-00000000000b') as join_result;

-- The guest tries to start the game. Only the host may.
select mp_start_game('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b',
  '[{"prompt_verse_key":"1:1","correct_verse_key":"1:2"}]') as guest_start;

-- The host starts it with two pre-generated rounds.
select mp_start_game('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
  '[{"game_mode":"multiple-choice","prompt_verse_key":"1:1","correct_verse_key":"1:2"},
    {"game_mode":"multiple-choice","prompt_verse_key":"112:1","correct_verse_key":"112:2"}]') as host_start;

select round_number, prompt_verse_key, correct_verse_key, started_at is not null as open
from game_rounds order by round_number;

-- Round 1: the host answers correctly, the guest answers wrong.
select mp_submit_answer(g.id, r.id, '00000000-0000-0000-0000-00000000000a', '1:2', false) as host_answer
from games g join game_rounds r on r.game_id = g.id and r.round_number = 1;
select mp_submit_answer(g.id, r.id, '00000000-0000-0000-0000-00000000000b', '1:3', false) as guest_answer
from games g join game_rounds r on r.game_id = g.id and r.round_number = 1;

-- The host tries to answer round 1 again.
select mp_submit_answer(g.id, r.id, '00000000-0000-0000-0000-00000000000a', '1:2', false) as host_again
from games g join game_rounds r on r.game_id = g.id and r.round_number = 1;

-- Round 2: both answer correctly; the guest is first this time.
select mp_submit_answer(g.id, r.id, '00000000-0000-0000-0000-00000000000b', '112:2', false) as guest_answer
from games g join game_rounds r on r.game_id = g.id and r.round_number = 2;
select mp_submit_answer(g.id, r.id, '00000000-0000-0000-0000-00000000000a', '112:2', false) as host_answer
from games g join game_rounds r on r.game_id = g.id and r.round_number = 2;

-- The results.
select r.round_number, p.display_name, a.answer_verse_key, a.is_correct, a.points_awarded
from round_answers a
join game_rounds r on r.id = a.round_id
join players p on p.id = a.player_id
order by r.round_number, a.server_received_at;

select p.display_name, rp.score from room_players rp join players p on p.id = rp.player_id order by rp.score desc;
select g.ended_at is not null as game_over, p.display_name as winner from games g left join players p on p.id = g.winner_id;
select display_name, total_points, total_wins from players order by display_name;
select * from verse_mistakes;
