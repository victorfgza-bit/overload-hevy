// node test/engine.test.mjs  — no dependencies
import assert from 'node:assert/strict';
import { analyze, buildRoutinePatch, stripCoachNote } from '../src/engine.js';

const day = (n) => new Date(Date.UTC(2026, 9, 1) + n * 864e5).toISOString();
const wk = (n, sets, id = 'EX1', title = 'Press') => ({ id: 'w' + n, start_time: day(n), routine_id: 'R1',
  exercises: [{ title, exercise_template_id: id, sets: sets.map(([w, r, rpe = 8.5]) => ({ type: 'normal', weight_kg: w, reps: r, rpe })) }] });
const routine = (w = 60, lo = 6, hi = 10, n = 3) => [{ id: 'R1', title: 'PUSH', notes: null, exercises: [{ exercise_template_id: 'EX1', title: 'Press', notes: 'mi nota', superset_id: null, rest_seconds: 120,
  sets: Array.from({ length: n }, () => ({ type: 'normal', weight_kg: w, reps: null, rep_range: { start: lo, end: hi } })) }] }];
const run = (workouts, routines = routine(), now = day(60)) => analyze({ workouts, routines, now: new Date(now) });
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('increase when every set reaches the top of the range', () => {
  const r = run([wk(50, [[55, 10], [55, 10], [55, 9]]), wk(55, [[60, 9], [60, 8], [60, 8]]), wk(58, [[60, 10], [60, 10], [60, 10]])]);
  const a = r.exercises[0];
  assert.equal(a.action, 'increase'); assert.equal(a.next.weight, 65); assert.deepEqual(a.next.reps, [6, 6, 6]);
});

ok('hold adds one rep to the weakest set', () => {
  const a = run([wk(50, [[60, 8], [60, 8], [60, 7]]), wk(57, [[60, 9], [60, 8], [60, 7]])]).exercises[0];
  assert.equal(a.action, 'hold'); assert.deepEqual(a.next.reps, [9, 8, 8]);
});

ok('decrease only when the first set misses the floor twice', () => {
  const a = run([wk(40, [[55, 8], [55, 8], [55, 7]]), wk(50, [[60, 5], [60, 5], [60, 4]]), wk(57, [[60, 5], [60, 4], [60, 4]])]).exercises[0];
  assert.equal(a.action, 'decrease'); assert.equal(a.next.weight, 55);
  const b = run([wk(50, [[60, 7], [60, 5], [60, 4]]), wk(57, [[60, 6], [60, 5], [60, 4]])]).exercises[0];
  assert.equal(b.action, 'hold');
});

ok('stall after 5+ weeks and 3+ sessions without beating weight or reps, with failure as cause', () => {
  const ws = [wk(0, [[60, 9, 9], [60, 8, 9.5], [60, 7, 10]])];
  for (let i = 1; i <= 7; i++) ws.push(wk(i * 7, [[60, 9, 9.5], [60, 7, 10], [60, 6, 10]]));
  const a = run(ws, routine(), day(52)).exercises[0];
  assert.equal(a.status, 'stalled');
  assert.ok(a.causes.some((c) => c.code === 'failure'));
});

ok('progressing when reps keep rising', () => {
  const ws = [6, 7, 8, 9].map((r, i) => wk(i * 7, [[60, r], [60, r], [60, r - 1]]));
  assert.equal(run(ws, routine(), day(25)).exercises[0].status, 'progressing');
});

ok('anomaly: a doubling of the weight is flagged and history restarts there', () => {
  const ws = [wk(0, [[20, 10]]), wk(7, [[20, 11]]), wk(14, [[40, 10]]), wk(21, [[40, 11]])];
  const a = run(ws, routine(40, 8, 12, 1), day(25)).exercises[0];
  assert.ok(a.anomaly); assert.equal(a.anomaly.from, 20); assert.equal(a.anomaly.to, 40);
  assert.equal(a.timeline.length, 2);
});

ok('step is the smallest jump the lifter already used', () => {
  const a = run([wk(30, [[57.5, 10], [57.5, 10], [57.5, 10]]), wk(40, [[60, 10], [60, 10], [60, 10]])]).exercises[0];
  assert.equal(a.step, 2.5); assert.equal(a.next.weight, 62.5);
});

ok('routine patch keeps user notes, replaces the coach line and only touches approved exercises', () => {
  const r = run([wk(50, [[60, 10], [60, 10], [60, 10]]), wk(57, [[60, 10], [60, 10], [60, 10]])]);
  const rt = routine()[0]; rt.exercises[0].notes = null; rt.exercises[0].pinned_notes = [{ id: 'n1', content: 'mi nota' }, { id: 'n2', content: '🤖 old' }];
  const p = buildRoutinePatch(rt, r, new Set(['EX1']), (a) => `${a.next.weight} kg`);
  const ex = p.body.routine.exercises[0];
  assert.deepEqual(ex.pinned_notes, [{ content: 'mi nota' }, { content: '🤖 65 kg' }]);
  assert.ok(ex.sets.every((s) => s.weight_kg === 65 && s.rep_range.start === 6));
  assert.equal(ex.rest_seconds, 120);
  const none = buildRoutinePatch(rt, r, new Set(), () => '');
  assert.equal(none.changes.length, 0); assert.equal(none.body.routine.exercises[0].sets[0].weight_kg, 60);
  assert.equal(stripCoachNote('a\n🤖 b'), 'a');
});

ok('exercises not trained for 5+ weeks are left out', () => {
  assert.equal(run([wk(0, [[60, 8]]), wk(7, [[60, 9]])], routine(), day(60)).exercises.length, 0);
});

console.log(`${n} tests passed`);
