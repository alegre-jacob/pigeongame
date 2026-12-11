-- 8 Ball: score = own-group balls pocketed in one turn (max 7) + 1 for legally sinking the called 8.
insert into public.games (id, higher_is_better, min_score, max_score) values ('pool', true, 0, 8)
on conflict (id) do update set higher_is_better = excluded.higher_is_better, min_score = excluded.min_score, max_score = excluded.max_score;
