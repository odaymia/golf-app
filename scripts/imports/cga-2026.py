"""One-off: the CGA TOUR's 2026 season (kept in Golf Genius) as a finished
past season of its Scribble league. Reads the round files and the league's
own season spreadsheet from a notes folder, writes the SQL to paste into the
Supabase SQL Editor.

    python3 scripts/imports/cga-2026.py <notes-folder> <league-id> > out.sql

Rounds keep the playing handicaps and Stableford points they were played
under (course.handicaps, settings.stablefordByEvent); the standings are the
league's official spreadsheet (summary.official), best 8 of 10 rounds.
"""
import glob, json, os, sys, uuid

notes, league = sys.argv[1], sys.argv[2]
ns = uuid.UUID('6f0dfc0f-a61a-4748-a4bc-7118dde7e096')  # stable ids: re-running gives the same SQL
sid = lambda *k: str(uuid.uuid5(ns, ':'.join(k)))
sheet = json.load(open(os.path.join(notes, 'sheet.json')))
files = [json.load(open(f)) for f in sorted(glob.glob(os.path.join(notes, 'round*.json')))]
rounds = [r for r in files if r['round'] != '2026 CGA TOUR Playoffs Finals']  # finals live in the Scribble tournament
players = list(sheet['rows'])
ALIASES = {'Matthew Ibrahim': ['Matt Ibrahim'], 'Jon Kassab': ['Jon Sturgill', 'Jonathan Sturgill', 'Jonathan Kassab']}
ph = lambda n: f'@@{n}@@'
ACC = {'preset': 'custom', 'points': {'albatross': 9, 'eagle': 6, 'birdie': 3, 'par': 1, 'bogey': 0, 'double': -2, 'triple': -2},
       'bonusOn': False, 'bonus': {'ace': 5, 'albatross': 3, 'eagle': 2, 'birdie': 1}}
PTS = [500, 350, 275, 230, 200, 175, 155, 140, 125, 115, 105, 95, 85, 75, 65, 55, 45, 35, 25, 15]

events = []
for i, r in enumerate(rounds):
    for n in r['scores']:
        assert n in players, (r['round'], n)
    eid = sid('event', str(i))
    events.append({
        'id': eid,
        'name': r['round'].replace('2026 CGA TOUR ', ''),
        'tier': r.get('tier', 'regular'),
        'order': i,
        'course': {
            'name': r['course'], 'key': r['courseKey'],
            'holes': [{'par': p, 'hcp': h} for p, h in zip(r['par'], r['strokeIndex'])],
            'tee': {k: v for k, v in r['tee'].items() if k in ('name', 'rating', 'slope', 'yards')},
            'handicaps': {ph(n): s['ph'] for n, s in r['scores'].items()},
        },
        'scores': {ph(n): s['gross'] for n, s in r['scores'].items()},
    })

settings = {
    'kind': 'league', 'unit': 'individual', 'scoring': 'stableford', 'net': True, 'season': 'points',
    'fieldSize': 20, 'pointsPreset': 'custom', 'pointsTable': PTS, 'majorMultiplier': 2, 'bestOf': 8,
    'stableford': {'preset': 'standard', 'points': {'albatross': 5, 'eagle': 4, 'birdie': 3, 'par': 2, 'bogey': 1, 'double': 0, 'triple': 0},
                   'bonusOn': False, 'bonus': ACC['bonus']},
    # Round 1 through Round 4 (Balboa) and the Chaldean Masters: accelerated points.
    'stablefordByEvent': {events[i]['id']: ACC for i in range(5)},
    'handicap': {'mode': 'index', 'allowance': 100, 'maxHandicap': None, 'offLow': True},
    'playoffs': {'on': False},
    'roundPayouts': {'regular': {'on': True, 'entry': 50, 'purse': '', 'places': [60, 30, 10]},
                     'major': {'on': True, 'entry': 100, 'purse': '', 'places': [60, 30, 10]}},
}

# The season from the spreadsheet: points per round, best 8 count.
totals = sheet['totals']
order = sorted(players, key=lambda n: -totals[n])
fmt = lambda x: f'{x:,.2f}'.rstrip('0').rstrip('.')
regular = len(sheet['cols'])
winners = [{n for n in players if (sheet['rows'][n][c] or 0) == max((sheet['rows'][m][c] or 0) for m in players)} for c in range(regular)]
summary_players = {}
for n in players:
    cards = [(r, r['scores'][n]) for r in rounds if n in r['scores']]
    best = None
    for r, s in cards:
        to_par = s['total'] - sum(r['par'])
        if best is None or to_par < best['toPar'] or (to_par == best['toPar'] and s['total'] < best['gross']):
            best = {'gross': s['total'], 'toPar': to_par, 'course': r['course'], 'date': r.get('date')}
    summary_players[ph(n)] = {
        'name': n, 'team': None, 'userId': None, 'rounds': len(cards),
        'wins': sum(1 for w in winners if n in w), 'best': best,
        'points': totals[n], 'position': order.index(n) + 1,
    }
summary = {
    'version': 1, 'official': True,
    'note': 'Official final standings · best 8 of 10 rounds count',
    'format': 'Net Stableford · Season points', 'unit': 'individual', 'rounds': len(rounds),
    'champion': {'keys': [ph('Wisam Cholagh')], 'names': ['Wisam Cholagh'], 'by': 'playoffs', 'players': []},
    'runnerUp': 'Laurence Romaya',
    'third': 'Jose Marchena',
    'standings': [{'key': ph(n), 'name': n, 'position': order.index(n) + 1, 'points': totals[n],
                   'value': f'{fmt(totals[n])} pts', 'played': sum(1 for r in rounds if not r.get('playoff') and n in r['scores'])} for n in order],
    'players': summary_players,
    'roster': [{'id': ph(n), 'name': n, 'team': None, 'index': None, 'userId': None} for n in players],
}

doc = json.dumps({'players': [{'name': n, 'aliases': [a.lower() for a in [n] + ALIASES.get(n, [])]} for n in players],
                  'events': events, 'settings': settings, 'summary': summary}, separators=(',', ':'))
assert '$doc$' not in doc
print(f"""-- CGA TOUR 2026 season (from Golf Genius) -> a finished past season of the
-- CGA TOUR league. Paste into Supabase: SQL Editor -> New query -> Run.
-- Made by scripts/imports/cga-2026.py. Refuses to run twice.
--   * The league's current season becomes "2027" (number 2); "2026" is added
--     before it, finished, with its 12 rounds and every scorecard.
--   * Players are matched to the league's spots by name. Anyone not in the
--     league gets a name-only spot that isn't playing (the last table lists
--     who matched).
drop table if exists cga_2026_map;
create temp table cga_2026_map (name text primary key, member_id uuid, matched boolean);

do $body$
declare
  v_league uuid := '{league}';
  v_season uuid := '{sid('season')}';
  v_doc text := $doc${doc}$doc$;
  d jsonb;
  p jsonb;
  ev jsonb;
  sc record;
  v_id uuid;
  v_current uuid;
begin
  if not exists (select 1 from leagues where id = v_league) then
    raise exception 'No league with id %', v_league;
  end if;
  if exists (select 1 from league_seasons where id = v_season) then
    raise exception 'The 2026 season is already imported';
  end if;
  select id into v_current from league_seasons where league_id = v_league and ended_at is null;
  if v_current is null then raise exception 'This league has no current season (run league_seasons.sql first)'; end if;

  for p in select * from jsonb_array_elements(v_doc::jsonb -> 'players') loop
    select m.id into v_id from league_members m
     where m.league_id = v_league
       and lower(trim(m.name)) in (select jsonb_array_elements_text(p -> 'aliases'))
     order by (m.user_id is not null) desc, m.created_at limit 1;
    if v_id is null then
      insert into league_members (league_id, name, plays) values (v_league, p ->> 'name', false) returning id into v_id;
      insert into cga_2026_map values (p ->> 'name', v_id, false);
    else
      insert into cga_2026_map values (p ->> 'name', v_id, true);
    end if;
    v_doc := replace(v_doc, '@@' || (p ->> 'name') || '@@', v_id::text);
  end loop;
  d := v_doc::jsonb;

  -- Seasons: 2026 (finished) first, then the current one as 2027.
  update league_seasons set number = number + 1000 where league_id = v_league;
  update league_seasons set number = number - 999 where league_id = v_league;
  update league_seasons set name = '2027' where id = v_current and name = '2026';
  insert into league_seasons (id, league_id, number, name, settings, summary, started_at, ended_at)
  values (v_season, v_league, 1, '2026', d -> 'settings', d -> 'summary', '2026-03-19 12:00-07', '2026-12-10 20:00-08');

  perform set_config('scribble.seasons', 'on', true);
  for ev in select * from jsonb_array_elements(d -> 'events') loop
    insert into league_events (id, league_id, name, event_date, course, status, tier, season_id, past, created_at)
    values ((ev ->> 'id')::uuid, v_league, ev ->> 'name', null, ev -> 'course', 'final', ev ->> 'tier', v_season, true,
            '2026-03-19 12:00-07'::timestamptz + make_interval(mins => (ev ->> 'order')::int));
    for sc in select key, value from jsonb_each(ev -> 'scores') loop
      insert into event_scores (event_id, member_id, league_id, gross, updated_by)
      values ((ev ->> 'id')::uuid, sc.key::uuid, v_league,
              array(select jsonb_array_elements_text(sc.value)::smallint), null);
    end loop;
  end loop;
  perform set_config('scribble.seasons', '', true);
end
$body$;

select name as "2026 player", case when matched then 'matched a spot in the league' else 'added (name only, not playing)' end as result
  from cga_2026_map order by matched, name;""")
