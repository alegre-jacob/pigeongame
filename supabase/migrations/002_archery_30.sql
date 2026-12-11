-- Archery is now one set of 3 arrows (max 30, was 9 arrows / max 90).
-- Cap new submissions at 30 and leave out-of-range legacy rows out of the rankings (kept, not deleted).

update public.games set max_score = 30 where id = 'archery';

create or replace function public.day_stats(p_day date, p_game text, p_raw numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
  n int;
  below int;
  equal int;
  lo numeric;
  hi numeric;
  hist int[];
begin
  select * into g from public.games where id = p_game;
  if not found then raise exception 'unknown game %', p_game; end if;

  -- Others = everyone except the caller, counting only scores valid under the game's current range.
  select count(*),
         count(*) filter (where case when g.higher_is_better then raw < p_raw else raw > p_raw end),
         count(*) filter (where raw = p_raw),
         min(raw), max(raw)
    into n, below, equal, lo, hi
    from public.scores
   where day = p_day and game = p_game and user_id is distinct from auth.uid()
     and raw between g.min_score and g.max_score;

  if n > 0 and hi > lo then
    select array_agg(coalesce(c, 0) order by b) into hist
      from generate_series(1, 20) b
      left join (
        select width_bucket(raw, lo, hi + (hi - lo) * 1e-9, 20) as bk, count(*)::int as c
          from public.scores
         where day = p_day and game = p_game
           and raw between g.min_score and g.max_score
         group by 1
      ) x on x.bk = b;
  end if;

  return jsonb_build_object(
    'n', n,
    'percentile', case when n > 0 then (below + equal / 2.0) / n * 100 else null end,
    'min', lo,
    'max', hi,
    'histogram', coalesce(to_jsonb(hist), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.day_stats(date, text, numeric) from public;
grant execute on function public.day_stats(date, text, numeric) to authenticated;
