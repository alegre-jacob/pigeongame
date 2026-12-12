-- Rank the score the player just played, not the first one stored.
-- The leaderboard still keeps only the first submission per player/day/game (on conflict do nothing),
-- but the percentile returned to the client is for p_raw, so the result screen always matches
-- the score shown (previously a stored 0 from an earlier attempt ranked an 11,300 at ~3%).
create or replace function public.submit_score(p_day date, p_game text, p_raw numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
  existing numeric;
  today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_day not between today - 1 and today then
    raise exception 'day out of range';
  end if;
  select * into g from public.games where id = p_game;
  if not found then raise exception 'unknown game %', p_game; end if;
  if p_raw < g.min_score or p_raw > g.max_score then raise exception 'score out of range'; end if;

  insert into public.scores (day, game, user_id, raw)
  values (p_day, p_game, auth.uid(), p_raw)
  on conflict (day, game, user_id) do nothing;

  select raw into existing from public.scores where day = p_day and game = p_game and user_id = auth.uid();
  return public.day_stats(p_day, p_game, p_raw) || jsonb_build_object('raw', existing);
end;
$$;
