-- Daily Pigeon schema. Players sign in anonymously (Supabase Auth → anonymous sign-ins enabled).

create table if not exists public.games (
  id text primary key,
  higher_is_better boolean not null,
  min_score numeric not null,
  max_score numeric not null
);

insert into public.games (id, higher_is_better, min_score, max_score) values
  ('wordhunt',   true,  0, 200000),
  ('anagrams',   true,  0, 100000),
  ('minigolf',   false, 3, 18),
  ('archery',    true,  0, 90),
  ('basketball', true,  0, 200),
  ('darts',      true,  0, 540)
on conflict (id) do update set
  higher_is_better = excluded.higher_is_better,
  min_score = excluded.min_score,
  max_score = excluded.max_score;

create table if not exists public.scores (
  day date not null,
  game text not null references public.games(id),
  user_id uuid not null default auth.uid(),
  raw numeric not null,
  created_at timestamptz not null default now(),
  primary key (day, game, user_id)
);
create index if not exists scores_day_game_raw on public.scores (day, game, raw);

alter table public.scores enable row level security;
alter table public.games enable row level security;

-- Anyone can read game metadata. Scores are only written/read through the RPCs below.
drop policy if exists games_read on public.games;
create policy games_read on public.games for select using (true);

-- Day stats: count, the caller-supplied score's percentile, and a 20-bucket histogram.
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

  -- Others = everyone except the caller.
  select count(*),
         count(*) filter (where case when g.higher_is_better then raw < p_raw else raw > p_raw end),
         count(*) filter (where raw = p_raw),
         min(raw), max(raw)
    into n, below, equal, lo, hi
    from public.scores
   where day = p_day and game = p_game and user_id is distinct from auth.uid();

  if n > 0 and hi > lo then
    select array_agg(coalesce(c, 0) order by b) into hist
      from generate_series(1, 20) b
      left join (
        select width_bucket(raw, lo, hi + (hi - lo) * 1e-9, 20) as bk, count(*)::int as c
          from public.scores
         where day = p_day and game = p_game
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

-- Submit a score (first submission per player/day/game wins) and return day stats for it.
create or replace function public.submit_score(p_day date, p_game text, p_raw numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
  existing numeric;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  -- Only today (UTC) or yesterday (late finishers across midnight).
  if p_day not between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date then
    raise exception 'day out of range';
  end if;
  select * into g from public.games where id = p_game;
  if not found then raise exception 'unknown game %', p_game; end if;
  if p_raw < g.min_score or p_raw > g.max_score then raise exception 'score out of range'; end if;

  insert into public.scores (day, game, user_id, raw)
  values (p_day, p_game, auth.uid(), p_raw)
  on conflict (day, game, user_id) do nothing;

  select raw into existing from public.scores where day = p_day and game = p_game and user_id = auth.uid();
  return public.day_stats(p_day, p_game, existing) || jsonb_build_object('raw', existing);
end;
$$;

revoke all on function public.day_stats(date, text, numeric) from public;
revoke all on function public.submit_score(date, text, numeric) from public;
grant execute on function public.day_stats(date, text, numeric) to authenticated;
grant execute on function public.submit_score(date, text, numeric) to authenticated;
