// Overload engine: double progression + plateau diagnosis for Hevy data.
// Pure functions, no I/O. Input uses the shapes of the Hevy public API
// (GET /v1/workouts, GET /v1/routines). Output is plain data with message
// codes; the UI turns codes into text (ES/EN).

export const DEFAULTS = {
  watchWeeks: 3,        // no progress for this long -> "watch"
  stallWeeks: 5,        // no progress for this long (and >= minSessions) -> "stalled"
  minSessions: 3,       // sessions since last progress needed before calling a stall
  staleWeeks: 5,        // exercise not trained for this long -> ignored
  failureRpe: 9.5,      // RPE counted as "at failure"
  anomalyUp: 0.35,      // top weight +35 % between sessions -> likely per-side -> total logging, or a new machine
  anomalyDown: 0.18,    // top weight -18 % that sticks -> likely a new machine (not a deload)
  bigJumpRatio: 0.075,  // weight increase >= 7.5 % is "a big jump"
};

const DAY = 864e5;
export const e1rm = (w, r) => (w || 0) * (1 + r / 30);
const round1 = (x) => Math.round(x * 10) / 10;
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mode = (a) => { const c = new Map(); let best = a[0], n = 0; for (const x of a) { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > n || (k === n && x > best)) { n = k; best = x; } } return best; };

// ---------- 1. history ----------
export function buildHistory(workouts) {
  const map = new Map();
  for (const w of workouts) {
    const date = new Date(w.start_time);
    for (const ex of w.exercises || []) {
      const sets = (ex.sets || [])
        .filter((s) => s.type !== 'warmup' && s.reps > 0)
        .map((s) => ({ w: s.weight_kg ?? 0, r: s.reps, rpe: s.rpe ?? null }));
      if (!sets.length) continue;
      const key = ex.exercise_template_id || 'title:' + ex.title;
      if (!map.has(key)) map.set(key, { key, title: ex.title, sessions: [] });
      const h = map.get(key);
      h.sessions.push({ date, workoutId: w.id, routineId: w.routine_id || null, sets });
    }
  }
  for (const h of map.values()) {
    h.sessions.sort((a, b) => a.date - b.date);
    h.title = h.title; // most recent title wins below
    const last = h.sessions[h.sessions.length - 1];
    h.lastDate = last.date;
  }
  return map;
}

// ---------- 2. routine targets ----------
export function routineTargets(routines) {
  const t = new Map();
  for (const r of routines || []) {
    (r.exercises || []).forEach((ex, idx) => {
      const sets = (ex.sets || []).filter((s) => s.type !== 'warmup');
      const rr = sets.find((s) => s.rep_range && s.rep_range.start)?.rep_range;
      const weight = sets.find((s) => s.weight_kg != null)?.weight_kg ?? null;
      const entry = { routineId: r.id, routineTitle: r.title, idx, nSets: sets.length, weight,
        range: rr ? { lo: rr.start, hi: rr.end ?? rr.start } : null, hasDuration: sets.some((s) => s.duration_seconds) };
      const key = ex.exercise_template_id;
      if (!t.has(key)) t.set(key, []);
      t.get(key).push(entry);
    });
  }
  return t;
}

function inferRange(sessions) {
  const reps = sessions.slice(-6).flatMap((s) => s.sets.map((x) => x.r));
  const m = median(reps);
  if (m <= 7) return { lo: 5, hi: 8, inferred: true };
  if (m <= 10) return { lo: 6, hi: 10, inferred: true };
  if (m <= 13) return { lo: 8, hi: 12, inferred: true };
  return { lo: 12, hi: 15, inferred: true };
}

// Smallest real jump the lifter has used on this exercise (plates / pin steps),
// snapped to common increments. Falls back to a load-based default.
const STEPS = [1, 1.25, 2, 2.5, 4, 5, 7.5, 10];
function inferStep(sessions) {
  const tops = sessions.map((s) => Math.max(...s.sets.map((x) => x.w))).filter((w) => w > 0);
  let step = Infinity;
  for (let i = 1; i < tops.length; i++) { const d = round1(Math.abs(tops[i] - tops[i - 1])); if (d >= 1 && d < step) step = d; }
  const w = tops[tops.length - 1] || 0;
  if (!isFinite(step)) step = w >= 60 ? 5 : w >= 15 ? 2.5 : 1;
  step = STEPS.filter((x) => x <= step).pop() || 1;
  return step;
}

const topWeight = (s) => Math.max(...s.sets.map((x) => x.w));
const setsAt = (s, w) => s.sets.filter((x) => x.w === w);

// ---------- 3. per-exercise analysis ----------
export function analyzeExercise(h, target, now, o) {
  // Cut history at the last anomaly (machine change, per-side -> total logging...)
  let sessions = h.sessions;
  const anomalies = [];
  for (let i = 1; i < sessions.length; i++) {
    const a = topWeight(sessions[i - 1]), b = topWeight(sessions[i]);
    if (!(a > 0 && b > 0)) continue;
    const up = (b - a) / a >= o.anomalyUp;
    const nxt = sessions[i + 1] ? topWeight(sessions[i + 1]) : b;
    const down = (a - b) / a >= o.anomalyDown && nxt <= b * 1.05; // a drop that sticks
    if (up || down) anomalies.push({ i, date: sessions[i].date, from: a, to: b });
  }
  const lastAnom = anomalies[anomalies.length - 1];
  if (lastAnom) sessions = sessions.slice(lastAnom.i);

  const last = sessions[sessions.length - 1];
  const bodyweight = sessions.every((s) => s.sets.every((x) => !x.w));
  const range = target?.range ? { ...target.range, inferred: false } : inferRange(sessions);
  const nTarget = target?.nSets || mode(sessions.slice(-4).map((s) => s.sets.length));
  const step = bodyweight ? 0 : inferStep(sessions);
  const W = topWeight(last);
  const atW = setsAt(last, W).slice(0, nTarget);
  const compound = range.lo <= 8;

  // --- progress timeline (the project rule: improve weight or reps) ---
  // A session is progress if some set beats every earlier set done at the same or a
  // heavier weight, or if total reps at the top weight beat the best earlier total there.
  const timeline = [];
  let lastProgress = sessions[0].date, sinceProgress = 0;
  const seen = []; const bestTotalAt = new Map();
  sessions.forEach((s, i) => {
    let prog = i === 0;
    for (const x of s.sets) {
      const prior = seen.filter((p) => p.w >= x.w);
      if (i > 0 && (prior.length === 0 || x.r > Math.max(...prior.map((p) => p.r)))) prog = true;
    }
    const tw = topWeight(s), tot = setsAt(s, tw).slice(0, nTarget).reduce((a, x) => a + x.r, 0);
    if (i > 0 && bestTotalAt.has(tw) && tot > bestTotalAt.get(tw)) prog = true;
    bestTotalAt.set(tw, Math.max(bestTotalAt.get(tw) || 0, tot));
    seen.push(...s.sets);
    if (prog) { lastProgress = s.date; sinceProgress = 0; } else sinceProgress++;
    const best = s.sets.reduce((b, x) => (e1rm(x.w, x.r) > e1rm(b.w, b.r) ? x : b), s.sets[0]);
    timeline.push({ date: s.date, e1rm: bodyweight ? Math.max(...s.sets.map((x) => x.r)) : round1(e1rm(best.w, best.r)), best, progress: prog });
  });
  const weeksSince = (now - lastProgress) / (7 * DAY);
  let status = 'progressing';
  if (weeksSince >= o.stallWeeks && sinceProgress >= o.minSessions) status = 'stalled';
  else if (weeksSince >= o.watchWeeks && sinceProgress >= 2) status = 'watch';

  // --- double progression decision ---
  const allTop = atW.length >= nTarget && atW.every((x) => x.r >= range.hi);
  const prev = sessions[sessions.length - 2];
  const prevAtW = prev && topWeight(prev) === W ? setsAt(prev, W).slice(0, nTarget) : null;
  const prevAllTop = prevAtW && prevAtW.length >= nTarget && prevAtW.every((x) => x.r >= range.hi);
  let action, next = { weight: W, reps: [] };
  if (allTop) {
    action = bodyweight ? 'harder' : 'increase';
    next.weight = bodyweight ? 0 : round1(W + step);
    next.reps = Array(nTarget).fill(range.lo);
    next.bigStep = !bodyweight && W > 0 && step / W >= 0.1 ? Math.round((step / W) * 100) : 0;
  } else if (!bodyweight && atW[0] && atW[0].r < range.lo && prevAtW?.[0] && prevAtW[0].r < range.lo) {
    // even the first, fresh set misses the floor two sessions running -> load is too heavy
    action = 'decrease';
    next.weight = round1(Math.max(step, W - step));
    next.reps = Array(nTarget).fill(range.lo + 1);
  } else {
    action = 'hold';
    const reps = Array.from({ length: nTarget }, (_, i) => atW[i]?.r ?? range.lo);
    const weakest = reps.indexOf(Math.min(...reps));
    reps[weakest] = Math.min(range.hi, reps[weakest] + 1);
    next.reps = reps.map((r) => Math.max(r, range.lo));
  }
  const lastFive = sessions.slice(-5);
  const rpes = lastFive.flatMap((s) => s.sets.map((x) => x.rpe)).filter((x) => x != null);
  const failShare = rpes.length ? rpes.filter((x) => x >= o.failureRpe).length / rpes.length : null;

  // --- causes (only when it matters) ---
  const causes = [];
  if (status !== 'progressing' || action === 'decrease') {
    const win = sessions.slice(-Math.max(3, Math.min(6, sinceProgress + 1)));
    const winRpe = win.flatMap((s) => s.sets.map((x) => x.rpe)).filter((x) => x != null);
    const share = winRpe.length ? winRpe.filter((x) => x >= o.failureRpe).length / winRpe.length : 0;
    const dropOff = median(win.map((s) => { const a = setsAt(s, topWeight(s)); return a.length > 1 ? a[0].r - a[a.length - 1].r : 0; }));
    if (winRpe.length >= 4 && share >= 0.5 && dropOff >= 2)
      causes.push({ code: 'failure', confidence: 'medium', evidence: { share: Math.round(share * 100), dropOff }, ref: 'refalo2024' });
    if (allTop && prevAllTop)
      causes.push({ code: 'notApplied', confidence: 'high', evidence: { weight: W, hi: range.hi, sessions: 2 }, ref: 'plotkin2022' });
    // last weight increase and what happened after it
    let inc = null;
    for (let i = sessions.length - 1; i > 0; i--) { const a = topWeight(sessions[i - 1]), b = topWeight(sessions[i]); if (b > a) { inc = { i, from: a, to: b }; break; } }
    if (inc && !bodyweight) {
      const ratio = (inc.to - inc.from) / inc.from;
      const after = sessions.slice(inc.i);
      const minAfter = Math.min(...after.map((s) => Math.min(...setsAt(s, topWeight(s)).map((x) => x.r))));
      if (ratio >= o.bigJumpRatio && minAfter < range.lo)
        causes.push({ code: 'bigJump', confidence: 'medium', evidence: { from: inc.from, to: inc.to, pct: Math.round(ratio * 100), minAfter, lo: range.lo }, ref: 'plotkin2022' });
    }
    const firstSet = win.map((s) => setsAt(s, topWeight(s))[0]?.r ?? 0);
    if (win.length >= 3 && median(firstSet) <= range.lo && !causes.some((c) => c.code === 'bigJump'))
      causes.push({ code: 'stuckBottom', confidence: 'medium', evidence: { median: median(firstSet), lo: range.lo }, ref: 'lopez2021' });
    if (range.hi - range.lo <= 2)
      causes.push({ code: 'narrowRange', confidence: 'low', evidence: { lo: range.lo, hi: range.hi }, ref: 'plotkin2022' });
    const recent = h.sessions.filter((s) => now - s.date <= 28 * DAY).length;
    const before = h.sessions.filter((s) => now - s.date > 28 * DAY && now - s.date <= 56 * DAY).length;
    if (before >= 3 && recent <= before * 0.6)
      causes.push({ code: 'lessFrequent', confidence: 'medium', evidence: { recent, before }, ref: 'pelland2024' });
    const setsRecent = median(h.sessions.filter((s) => now - s.date <= 28 * DAY).map((s) => s.sets.length));
    const setsBefore = median(h.sessions.filter((s) => now - s.date > 28 * DAY && now - s.date <= 56 * DAY).map((s) => s.sets.length));
    if (setsBefore && setsRecent && setsRecent <= setsBefore - 1)
      causes.push({ code: 'fewerSets', confidence: 'low', evidence: { recent: setsRecent, before: setsBefore }, ref: 'pelland2024' });
    if (!causes.length) causes.push({ code: 'unclear', confidence: 'low', evidence: {}, ref: 'kassiano2022' });
  }

  return {
    key: h.key, title: h.title, bodyweight, compound, range, nTarget, step,
    last: { date: last.date, weight: W, reps: last.sets.filter((x) => x.w === W).map((x) => x.r), rpe: last.sets.map((x) => x.rpe) },
    action, next, rir: compound ? 'compound' : 'isolation', failShare,
    status, weeksSince: round1(weeksSince), sinceProgress, lastProgress, sinceStart: +lastProgress === +sessions[0].date,
    timeline, causes, anomaly: lastAnom ? { date: lastAnom.date, from: lastAnom.from, to: lastAnom.to } : null,
    targets: target ? [target] : [],
  };
}

// ---------- 4. whole account ----------
export function analyze({ workouts, routines, now = new Date(), opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  const hist = buildHistory(workouts);
  const targets = routineTargets(routines);
  const exercises = [];
  for (const h of hist.values()) {
    if ((now - h.lastDate) / (7 * DAY) > o.staleWeeks) continue;
    if (h.sessions.length < 2) continue;
    const t = targets.get(h.key);
    const a = analyzeExercise(h, t?.[0], now, o);
    a.targets = t || [];
    exercises.push(a);
  }
  // global fatigue: several lifts clearly below their recent best at once
  const dropping = exercises.filter((a) => {
    const tl = a.timeline; if (tl.length < 4) return false;
    const recent = tl.filter((p) => now - p.date <= 14 * DAY).map((p) => p.e1rm);
    const before = tl.filter((p) => now - p.date > 14 * DAY && now - p.date <= 42 * DAY).map((p) => p.e1rm);
    return recent.length && before.length && Math.max(...recent) < Math.max(...before) * 0.95;
  });
  const deload = dropping.length >= 3 && dropping.length >= exercises.length * 0.25
    ? { exercises: dropping.map((a) => a.title) } : null;
  const counts = { progressing: 0, watch: 0, stalled: 0 };
  exercises.forEach((a) => counts[a.status]++);
  return { now, exercises, counts, deload, opts: o };
}

// ---------- 5. routine patch (what the agent writes back to Hevy) ----------
const COACH_TAG = '🤖';
export function stripCoachNote(notes) {
  if (!notes) return '';
  return notes.split('\n').filter((l) => !l.startsWith(COACH_TAG)).join('\n').trim();
}

// The user's own notes on a routine exercise, as PUT pinned_notes input ({content}).
// Hevy returns pinned_notes [{id, content, created_at}]; older payloads may carry a single `notes` string.
function userNotes(ex) {
  if (Array.isArray(ex.pinned_notes)) {
    return ex.pinned_notes.map((n) => ({ content: n.content })).filter((n) => n.content && !n.content.startsWith(COACH_TAG));
  }
  const legacy = stripCoachNote(ex.notes);
  return legacy ? [{ content: legacy }] : [];
}
const allNotes = (ex) => (Array.isArray(ex.pinned_notes) ? ex.pinned_notes.map((n) => ({ content: n.content }))
  : ex.notes ? [{ content: ex.notes }] : []);

// Returns { routineId, title, body (PUT /v1/routines/{id}), changes: [...] }
// Untouched exercises are sent back exactly as they were (Hevy's PUT replaces the whole routine).
export function buildRoutinePatch(routine, analysis, approvedKeys, noteFor) {
  const byKey = new Map(analysis.exercises.map((a) => [a.key, a]));
  const changes = [];
  const exercises = routine.exercises.map((ex) => {
    const a = byKey.get(ex.exercise_template_id);
    const base = {
      exercise_template_id: ex.exercise_template_id,
      superset_id: ex.superset_id ?? null,
      rest_seconds: ex.rest_seconds ?? null,
      pinned_notes: allNotes(ex),
      sets: ex.sets.map((s) => ({ type: s.type, weight_kg: s.weight_kg ?? null, reps: s.reps ?? null,
        distance_meters: s.distance_meters ?? null, duration_seconds: s.duration_seconds ?? null,
        custom_metric: s.custom_metric ?? null,
        ...(s.rep_range ? { rep_range: { start: s.rep_range.start, end: s.rep_range.end } } : {}) })),
    };
    if (!a || !approvedKeys.has(a.key)) return base;
    const oldW = base.sets.find((s) => s.weight_kg != null)?.weight_kg ?? null;
    const newW = a.bodyweight ? oldW : a.next.weight;
    const note = noteFor(a);
    base.pinned_notes = [...userNotes(ex), { content: `${COACH_TAG} ${note}` }];
    base.sets = base.sets.map((s) => (s.type === 'warmup' || s.weight_kg == null && a.bodyweight ? s : { ...s, weight_kg: newW }));
    changes.push({ key: a.key, title: a.title, from: oldW, to: newW, note });
    return base;
  });
  return { routineId: routine.id, title: routine.title,
    body: { routine: { title: routine.title, folder_id: routine.folder_id ?? null, notes: routine.notes ?? null, exercises } }, changes };
}

// ---------- 6. compact facts for the AI coach note ----------
// Only these facts reach the model; every sentence it writes must point back to one of them by id.
export function coachFacts(res) {
  const ex = res.exercises.map((a) => ({
    id: a.key, name: a.title, status: a.status, weeks_without_progress: a.weeksSince, sessions_since_progress: a.sinceProgress,
    rep_range: `${a.range.lo}-${a.range.hi}`, last: `${a.last.weight ?? 0} kg x ${a.last.reps.join('/')}`,
    next: { action: a.action, weight_kg: a.next.weight, reps: a.next.reps.join('/'), big_step_pct: a.next.bigStep || 0 },
    share_sets_rpe_9_5_plus: a.failShare == null ? null : Math.round(a.failShare * 100),
    causes: a.causes.map((c) => ({ code: c.code, confidence: c.confidence, evidence: c.evidence })),
    data_flag: a.anomaly ? `weight changed ${a.anomaly.from} -> ${a.anomaly.to} kg; analysed from there` : null,
  }));
  return { as_of: new Date(res.now).toISOString().slice(0, 10), counts: res.counts, deload_suggested: !!res.deload, exercises: ex };
}
