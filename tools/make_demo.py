"""Generate the judges' demo: a fictional lifter ("Alex"), 16 weeks of Push/Pull/Legs,
with one planted case per detector. Deterministic. Output: src/demo-workouts.json, src/demo-routines.json."""
import json, datetime, random
random.seed(7)
START = datetime.datetime(2026, 8, 24, 7, 30)  # Monday
WEEKS = 16
NOW = '2026-12-14T08:00:00+01:00'

def sets(w, reps, rpes): return [(w, r, p) for r, p in zip(reps, rpes)]

# Each exercise: template id, title, routine, rep range, n sets, fn(week) -> list[(w, reps, rpe)] or None (skipped)
def incline(i):            # stalled since week 4: too much failure, big rep drop-off
    if i < 4: return sets(30 + 2.5 * (i // 2) * 0 + (2.5 if i >= 2 else 0), [8 + i % 2, 8, 7], [9, 9.5, 10])
    return sets(32.5, [9, 7, 6] if i % 2 else [8, 7, 6], [9.5, 10, 10])
def ohp(i):                # steady double progression
    w = 20 + 2.5 * (i // 4); r = 8 + (i % 4)
    return sets(w, [min(r, 12), min(r, 12) - (i % 2)], [8.5, 9])
def dips(i):               # weight jump too big: 20 -> 25 kg at week 6, reps collapse
    if i < 6: return sets(20, [8 + i // 2, 8 + i // 2, 7 + i // 2], [8.5, 9, 9])
    return sets(25, [6, 5, 5] if i % 2 else [5, 5, 4], [9.5, 10, 10])
def pushdown(i):           # progression not applied: 12/12/12 for 5 weeks at the same weight
    if i < 6: return sets(35, [10 + i // 3, 10 + i // 3, 10], [8.5, 9, 9])
    if i < 11: return sets(40, [10 + (i - 6) // 2] * 3, [8.5, 9, 9])
    return sets(40, [12, 12, 12], [8.5, 8.5, 9])
def lateral(i):            # reps creep up
    return sets(10 if i < 8 else 12, [12 + (i % 8) // 2] * 3, [9, 9, 9.5])
def pulldown(i):           # progressing, at the top now -> increase
    w = 55 + 5 * (i // 5); r = min(10, 7 + i % 5)
    return sets(w, [r, r, r - (0 if i % 5 == 4 else 1)], [8.5, 9, 9])
def tbar(i):               # narrow 6-8 range, flat for weeks
    if i < 5: return sets(40 + 5 * (i // 3), [7, 7, 6], [9, 9, 9.5])
    return sets(45, [7, 7, 6] if i % 2 else [7, 6, 6], [9, 9, 9.5])
def cablerow(i):           # trained less often lately (every other pull day)
    if i >= 12 and i != 13: return None
    w = 50 if i < 6 else 55
    return sets(w, [10, 10] if i < 10 else [10, 9], [9, 9])
def preacher(i):
    w = 25 + 2.5 * (i // 5); r = 8 + i % 5
    return sets(w, [min(r, 12), min(r, 12)], [9, 9])
def reardelt(i):           # logging changed from both cables to one: 20 -> 10 kg
    if i < 7: return sets(20, [12, 12, 11], [9, 9, 9])
    return sets(10, [12 + min(3, (i - 7) // 3)] * 3, [9, 9, 9])
def hack(i):               # new machine at week 5: 120 -> 90 kg, then progressing
    if i < 5: return sets(120, [8, 8, 7], [9, 9, 9])
    w = 90 + 5 * ((i - 5) // 3); r = 7 + (i - 5) % 3
    return sets(w, [r + 1, r, r], [8.5, 9, 9])
def legpress(i):           # stuck at the bottom of 8-12
    if i < 4: return sets(140 + 10 * (i // 2), [9, 9, 8], [9, 9, 9.5])
    return sets(160, [8, 8, 7] if i % 2 else [8, 7, 7], [9.5, 9.5, 10])
def legcurl(i):            # jumped, first set misses the floor twice -> drop
    if i < 13: return sets(40 + 5 * (i // 5), [12 + i % 5 // 2, 12, 11], [9, 9, 9.5])
    return sets(55, [9, 8, 8], [9.5, 10, 10])
def rdl(i):
    w = 50 + 5 * (i // 4); r = 8 + i % 4
    return sets(w, [r, r, r - 1], [8, 8.5, 9])
def calf(i):               # flat, no failure, no obvious cause
    if i < 4: return sets(60 + 5 * (i // 2), [13, 12, 12, 12], [8, 8, 8.5, 8.5])
    return sets(65, [13, 12, 12, 12] if i % 2 else [12, 12, 12, 12], [8, 8, 8, 8.5])
def abwheel(i):            # bodyweight, now beyond the range
    return [(None, min(16, 8 + i // 2), 8.5)] * 3

EX = [
  # routine, template id, title, lo, hi, n, fn
  ('Push', '07B38369', 'Incline Bench Press (Dumbbell)', 6, 10, 3, incline),
  ('Push', '9930DF71', 'Seated Overhead Press (Dumbbell)', 8, 12, 2, ohp),
  ('Push', '29472BE1', 'Chest Dip (Weighted)', 6, 10, 3, dips),
  ('Push', '93A552C6', 'Triceps Pushdown', 10, 12, 3, pushdown),
  ('Push', '422B08F1', 'Lateral Raise (Dumbbell)', 12, 15, 3, lateral),
  ('Pull', '6A6C31A5', 'Lat Pulldown (Cable)', 6, 10, 3, pulldown),
  ('Pull', '6A8D3193', 'Chest Supported T Bar Row', 6, 8, 3, tbar),
  ('Pull', 'C3BCABB3', 'Seated Cable Row - Bar Wide Grip', 8, 12, 2, cablerow),
  ('Pull', '1E9A6B8E', 'Preacher Curl (Machine)', 8, 12, 2, preacher),
  ('Pull', 'C315DC2A', 'Rear Delt Reverse Fly (Cable)', 10, 15, 3, reardelt),
  ('Legs', '1E42FD5F', 'Hack Squat (Machine)', 6, 10, 3, hack),
  ('Legs', '0EB695C9', 'Leg Press Horizontal (Machine)', 8, 12, 3, legpress),
  ('Legs', 'B8127AD1', 'Lying Leg Curl (Machine)', 10, 15, 3, legcurl),
  ('Legs', '72CFFAD5', 'Romanian Deadlift (Dumbbell)', 8, 12, 3, rdl),
  ('Legs', 'E05C2C38', 'Standing Calf Raise (Machine)', 12, 15, 4, calf),
  ('Legs', '99D5F10E', 'Ab Wheel', 8, 12, 3, abwheel),
]
RID = {'Push': 'demo-push', 'Pull': 'demo-pull', 'Legs': 'demo-legs'}
DAY = {'Push': 0, 'Pull': 2, 'Legs': 4}
workouts = []
for i in range(WEEKS):
    for name in ('Push', 'Pull', 'Legs'):
        if (i, name) in {(3, 'Pull'), (9, 'Legs')}: continue  # two missed sessions
        st = START + datetime.timedelta(days=7 * i + DAY[name], minutes=random.randint(-20, 40))
        exs = []
        for r, tid, title, lo, hi, n, fn in EX:
            if r != name: continue
            s = fn(i)
            if not s: continue
            exs.append({'index': len(exs), 'title': title, 'exercise_template_id': tid, 'notes': None, 'superset_id': None,
                        'sets': [{'index': k, 'type': 'normal', 'weight_kg': w, 'reps': rp, 'distance_meters': None,
                                  'duration_seconds': None, 'rpe': rpe} for k, (w, rp, rpe) in enumerate(s)]})
        workouts.append({'id': f'demo-{name.lower()}-{i:02d}', 'title': name, 'routine_id': RID[name], 'description': '',
                         'start_time': st.strftime('%Y-%m-%dT%H:%M:00+01:00'),
                         'end_time': (st + datetime.timedelta(minutes=70)).strftime('%Y-%m-%dT%H:%M:00+01:00'), 'exercises': exs})
workouts.sort(key=lambda w: w['start_time'], reverse=True)
last = {}
for w in reversed(workouts):
    for e in w['exercises']: last[e['exercise_template_id']] = e['sets'][0]['weight_kg']
routines = []
for name in ('Push', 'Pull', 'Legs'):
    routines.append({'id': RID[name], 'title': name, 'folder_id': None, 'notes': None, 'exercises': [
        {'index': k, 'title': title, 'exercise_template_id': tid, 'pinned_notes': [], 'superset_id': None, 'rest_seconds': 120,
         'sets': [{'index': j, 'type': 'normal', 'weight_kg': last.get(tid), 'reps': None, 'rep_range': {'start': lo, 'end': hi}} for j in range(n)]}
        for k, (r, tid, title, lo, hi, n, fn) in enumerate([e for e in EX if e[0] == name])]})
def dump(path, arr):
    with open(path, 'w') as f: f.write('[\n' + ',\n'.join(json.dumps(x, separators=(',', ':')) for x in arr) + '\n]\n')
import sys
out = sys.argv[1]
dump(out + '/demo-workouts.json', workouts); dump(out + '/demo-routines.json', routines)
print(len(workouts), 'workouts; now =', NOW)
