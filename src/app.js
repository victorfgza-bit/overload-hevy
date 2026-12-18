import { analyze, buildRoutinePatch } from './engine.js';

{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} }, del(k) { try { sessionStorage.removeItem(k); } catch {} } };
const prefs = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

// ---------------- text (ES / EN) ----------------
const kg = (x) => (x == null ? '' : String(x).replace('.', L === 'es' ? ',' : '.'));
const T = {
  es: {
    src_demo: 'Demo: atleta de ejemplo (datos ficticios) · 16 semanas · a 14 dic 2026',
    src_live: (n) => `Conectado a Hevy · ${n} entrenos leídos`,
    headline: (c) => c.stalled ? `${c.stalled} ejercicios estancados; el resto, con su peso de hoy` : 'Todo progresa: estos son tus pesos de hoy',
    lede: 'Lee tus entrenos de Hevy, aplica doble progresión a cada ejercicio, explica por qué se estanca y escribe los pesos en tu rutina cuando tú lo apruebas.',
    tally: ['progresando', 'en vigilancia', 'estancados'],
    tabs: ['Hoy', 'Estancados', 'Cómo decide', 'Conectar'],
    act: { increase: 'Sube', hold: 'Mantén', decrease: 'Baja', harder: 'Más difícil' },
    last: 'Última', reps: 'reps', cols: ['Serie', 'Anterior', 'kg', 'Reps'], coachLbl: 'Nota del entrenador', readAll: 'Leer la nota completa', more: (n) => n === 1 ? 'Otra causa posible' : `Otras ${n} causas posibles`, jsonLbl: 'Ver el JSON que se envía',
    why: {
      increase: (a) => `Hiciste ${a.range.hi}+ reps en todas las series. Sube y vuelve a empezar desde ${a.range.lo}.`,
      hold: (a) => `Aún no llegas a ${a.range.hi} en todas (rango ${a.range.lo}–${a.range.hi}). Suma 1 rep a la serie más floja.`,
      decrease: (a) => `Tu primera serie no llega a ${a.range.lo} dos sesiones seguidas: el peso es demasiado.`,
      harder: (a) => `Superas el rango ${a.range.lo}–${a.range.hi} con tu peso corporal: añade carga o una variante más dura.`,
    },
    rir: { compound: 'RIR 1–2 en todas', isolation: 'RIR 1–2; la última puede ir al fallo' },
    bigStep: (p, a) => `Salto grande (+${p} %). Si no llegas a ${a.range.lo}, vuelve al peso anterior y sube el techo a ${a.range.hi + 2} reps.`,
    inferred: 'rango estimado de tu historial (la rutina no tiene rango de reps)',
    anomaly: (x) => `Revisa: el peso pasó de ${kg(x.from)} a ${kg(x.to)} kg el ${fmtDate(x.date)}. ¿Cambio de máquina o de forma de apuntar? Solo analizo desde ahí.`,
    apply: 'Aplicar', selected: (n) => n === 1 ? '1 cambio seleccionado' : `${n} cambios seleccionados`,
    write: 'Escribir en Hevy',
    prevTitle: (t) => `Cambios para la rutina ${t}`,
    prevDemo: 'Modo demo: no se envía nada. Esto es exactamente lo que se mandaría a Hevy (PUT /v1/routines/{id}). Tus notas se conservan; la línea del coach empieza por 🤖.',
    prevLive: 'Revisa los cambios. Se escriben en tu rutina y los verás al empezar el entreno en Hevy.',
    confirm: 'Confirmar y escribir', copy: 'Copiar JSON', copied: 'Copiado', done: 'Rutina actualizada en Hevy.', fail: (e) => `No se pudo escribir: ${e}`,
    noChanges: 'No hay cambios seleccionados.',
    note: (a) => `${a.action === 'harder' ? 'Añade carga' : kg(a.next.weight) + ' kg'} × ${a.next.reps.join('/')} · ${a.compound ? 'RIR 1–2' : 'RIR 1–2, última al fallo'}`,
    deload: (n) => `${n.length} ejercicios han caído más de un 5 % a la vez en las últimas 2 semanas (${n.slice(0, 4).join(', ')}…). Considera una semana suave: la mitad de series, RIR 3.`,
    stallTitle: 'Estancados y en vigilancia', stallNone: 'Ningún ejercicio estancado. Bien.',
    weeks: (w, a) => `${a.sinceStart ? '≥ ' : ''}${kg(w)} sem sin mejorar`, sessions: (n) => `${n} sesiones`,
    spark: 'e1RM por sesión (Epley); rojo = desde la última mejora',
    sparkBw: 'Mejor serie (reps) por sesión; rojo = desde la última mejora',
    conf: { high: 'confianza alta', medium: 'confianza media', low: 'confianza baja' },
    cause: {
      failure: ['Demasiado fallo', (e) => `${e.share} % de las series a RPE ≥ 9,5 y pierdes ${e.dropOff} reps de la 1.ª a la última.`, '3 semanas a RIR 1–2 (RPE 8–9) con el mismo peso: las reps se igualan entre series y la progresión vuelve.'],
      notApplied: ['Progresión no aplicada', (e) => `Ya hiciste ${e.hi}+ reps en todas las series con ${kg(e.weight)} kg dos sesiones seguidas.`, 'Sube el peso: es la propuesta de la próxima sesión.'],
      bigJump: ['Salto de peso grande', (e) => `Subiste de ${kg(e.from)} a ${kg(e.to)} kg (+${e.pct} %) y desde entonces bajas a ${e.minAfter} reps (suelo del rango: ${e.lo}).`, 'Usa un salto más pequeño si la máquina lo permite, o sube el techo del rango 2 reps antes de volver a subir.'],
      stuckBottom: ['Atascado en el suelo del rango', (e) => `Tu primera serie se queda en ${e.median} reps (suelo: ${e.lo}).`, 'Baja un escalón de peso y reconstruye hacia el techo. Cualquier rango de 5 a 30 reps cerca del fallo hace crecer.'],
      narrowRange: ['Rango muy estrecho', (e) => `Rango ${e.lo}–${e.hi}: solo ${e.hi - e.lo} reps de margen antes de subir.`, (e) => `Amplía a ${e.lo}–${e.hi + 2} para que la doble progresión tenga espacio.`],
      lessFrequent: ['Lo entrenas menos', (e) => `${e.recent} sesiones en las últimas 4 semanas frente a ${e.before} en las 4 anteriores.`, 'Recupera la frecuencia antes de cambiar nada más.'],
      fewerSets: ['Menos series', (e) => `${e.recent} series por sesión frente a ${e.before} antes.`, (e) => `Vuelve a ${e.before} series.`],
      unclear: ['Sin causa clara en tu registro', () => 'Ni fallo excesivo, ni saltos grandes, ni menos frecuencia o series.', 'Sueño, comida y técnica no están en Hevy. Si sigue así, prueba una variante que trabaje el músculo más estirado y mantenla 2–3 mesociclos.'],
    },
    howTitle: 'Cómo decide',
    how: [
      '<b>Doble progresión.</b> Cada ejercicio tiene un rango de reps (el de tu rutina de Hevy o uno estimado). Mientras no llegues al techo en todas las series, mantienes el peso y sumas una rep a la serie más floja. Al llegar, sube el escalón de peso más pequeño que ya has usado en ese ejercicio.',
      '<b>Bajar.</b> Solo si la primera serie, fresca, no llega al suelo del rango dos sesiones seguidas. Que las últimas series caigan no es motivo: es fatiga.',
      '<b>Estancado.</b> Sin superar ni peso ni reps (mejor serie o total de reps con el peso de trabajo) durante 5 semanas y al menos 3 sesiones. Entre 3 y 5 semanas: en vigilancia.',
      '<b>Causas.</b> Mira tu RPE, la caída de reps entre series, el tamaño del último salto, dónde te quedas dentro del rango, la frecuencia y las series. Cada causa enseña sus números y su nivel de confianza. Si no hay ninguna, lo dice.',
      '<b>Datos raros.</b> Un salto de peso de +35 % o una bajada de −18 % que se mantiene se marca para revisar (cambio de máquina, apuntar el total en vez de un lado) y el análisis empieza desde ahí.',
      '<b>Tú decides.</b> Nada se escribe en Hevy sin que marques cada cambio y confirmes. Tus notas se conservan; la línea del coach empieza por 🤖 y se sustituye en cada actualización.',
    ],
    refsTitle: 'Evidencia usada',
    footer: 'Prototipo para Hevy Labs. e1RM con la fórmula de Epley: peso × (1 + reps/30). Las recomendaciones son orientativas y no sustituyen a un entrenador.',
    connTitle: 'Conectar tu cuenta de Hevy',
    connText: 'La versión publicada se conecta con OAuth de Hevy (permisos: leer entrenos, leer y modificar rutinas). El secreto de la app vive solo en el backend; tu token se queda en esta pestaña. Esta vista previa no puede salir a internet, así que aquí solo funciona la demo.',
    connBackend: 'URL del backend', connClient: 'Client ID de la app de Hevy', connBtn: 'Conectar con Hevy', connOut: 'Desconectar', connDemo: 'Volver a la demo',
    loading: 'Leyendo tus entrenos…',
    coachBy: (m, ex) => ex ? `Nota de ejemplo escrita por IA (${m}) a partir de estos números. Con tu cuenta se genera en vivo.` : `Escrita por IA (${m}) solo con los números de abajo. Pulsa un ejercicio para ver sus datos.`,
    coachLoading: 'La IA está escribiendo tu nota de la semana…', coachFail: 'No se pudo generar la nota del entrenador; el resto funciona igual.',
    connectShort: 'Conectar Hevy', connReady: 'Esta web ya está configurada: solo tienes que autorizar el acceso en Hevy.',
  },
  en: {
    src_demo: 'Demo: sample lifter (made-up data) · 16 weeks · as of 14 Dec 2026',
    src_live: (n) => `Connected to Hevy · ${n} workouts read`,
    headline: (c) => c.stalled ? `${c.stalled} exercises have stalled; the rest have today's weight ready` : "Everything is progressing: here are today's weights",
    lede: 'Reads your Hevy workouts, applies double progression to every exercise, explains why a lift stalls, and writes the weights into your routine once you approve them.',
    tally: ['progressing', 'to watch', 'stalled'],
    tabs: ['Today', 'Plateaus', 'How it works', 'Connect'],
    act: { increase: 'Add weight', hold: 'Hold', decrease: 'Drop', harder: 'Harder' },
    last: 'Last', reps: 'reps', cols: ['Set', 'Previous', 'kg', 'Reps'], coachLbl: 'Coach note', readAll: 'Read the full note', more: (n) => n === 1 ? 'One more possible cause' : `${n} more possible causes`, jsonLbl: 'See the JSON that is sent',
    why: {
      increase: (a) => `You hit ${a.range.hi}+ reps on every set. Go up and restart from ${a.range.lo}.`,
      hold: (a) => `Not at ${a.range.hi} on every set yet (range ${a.range.lo}–${a.range.hi}). Add 1 rep to your weakest set.`,
      decrease: (a) => `Your first set missed ${a.range.lo} two sessions running: the load is too heavy.`,
      harder: (a) => `You beat ${a.range.lo}–${a.range.hi} with bodyweight: add load or a harder variation.`,
    },
    rir: { compound: '1–2 RIR on every set', isolation: '1–2 RIR; last set can go to failure' },
    bigStep: (p, a) => `Big jump (+${p}%). If you miss ${a.range.lo}, go back and raise the top of the range to ${a.range.hi + 2}.`,
    inferred: 'range estimated from your history (the routine has no rep range)',
    anomaly: (x) => `Check this: the weight went from ${kg(x.from)} to ${kg(x.to)} kg on ${fmtDate(x.date)}. New machine, or a change in how you log it? Analysis starts from there.`,
    apply: 'Apply', selected: (n) => n === 1 ? '1 change selected' : `${n} changes selected`,
    write: 'Write to Hevy',
    prevTitle: (t) => `Changes for routine ${t}`,
    prevDemo: 'Demo mode: nothing is sent. This is exactly what would go to Hevy (PUT /v1/routines/{id}). Your notes are kept; the coach line starts with 🤖.',
    prevLive: 'Review the changes. They are written into your routine and show up when you start the workout in Hevy.',
    confirm: 'Confirm and write', copy: 'Copy JSON', copied: 'Copied', done: 'Routine updated in Hevy.', fail: (e) => `Could not write: ${e}`,
    noChanges: 'No changes selected.',
    note: (a) => `${a.action === 'harder' ? 'Add load' : kg(a.next.weight) + ' kg'} × ${a.next.reps.join('/')} · ${a.compound ? '1–2 RIR' : '1–2 RIR, last set to failure'}`,
    deload: (n) => `${n.length} exercises dropped more than 5% at once in the last 2 weeks (${n.slice(0, 4).join(', ')}…). Consider an easy week: half the sets, 3 RIR.`,
    stallTitle: 'Stalled and to watch', stallNone: 'No stalled exercises. Nice.',
    weeks: (w, a) => `${a.sinceStart ? '≥ ' : ''}${kg(w)} wk without progress`, sessions: (n) => `${n} sessions`,
    spark: 'e1RM per session (Epley); red = since the last improvement',
    sparkBw: 'Best set (reps) per session; red = since the last improvement',
    conf: { high: 'high confidence', medium: 'medium confidence', low: 'low confidence' },
    cause: {
      failure: ['Too much failure', (e) => `${e.share}% of sets at RPE ≥ 9.5 and you lose ${e.dropOff} reps from the first set to the last.`, '3 weeks at 1–2 RIR (RPE 8–9) with the same load: reps even out across sets and progress comes back.'],
      notApplied: ['Progression not applied', (e) => `You already did ${e.hi}+ reps on every set at ${kg(e.weight)} kg two sessions running.`, "Add weight: it's the next-session suggestion."],
      bigJump: ['Weight jump too big', (e) => `You went from ${kg(e.from)} to ${kg(e.to)} kg (+${e.pct}%) and since then drop to ${e.minAfter} reps (range floor: ${e.lo}).`, 'Use a smaller jump if the machine allows it, or raise the top of the range by 2 reps before going up again.'],
      stuckBottom: ['Stuck at the bottom of the range', (e) => `Your first set stays at ${e.median} reps (floor: ${e.lo}).`, 'Drop one weight step and build back to the top. Any range from 5 to 30 reps near failure builds muscle.'],
      narrowRange: ['Range too narrow', (e) => `Range ${e.lo}–${e.hi}: only ${e.hi - e.lo} reps of room before going up.`, (e) => `Widen it to ${e.lo}–${e.hi + 2} so double progression has room.`],
      lessFrequent: ['Trained less often', (e) => `${e.recent} sessions in the last 4 weeks vs ${e.before} in the 4 before.`, 'Restore the frequency before changing anything else.'],
      fewerSets: ['Fewer sets', (e) => `${e.recent} sets per session vs ${e.before} before.`, (e) => `Go back to ${e.before} sets.`],
      unclear: ['No clear cause in your log', () => 'No excess failure, no big jumps, no drop in frequency or sets.', "Sleep, food and technique aren't in Hevy. If it stays flat, try a variation that loads the muscle more stretched and keep it 2–3 mesocycles."],
    },
    howTitle: 'How it decides',
    how: [
      '<b>Double progression.</b> Every exercise has a rep range (from your Hevy routine, or estimated). Until you reach the top on every set, keep the weight and add one rep to the weakest set. Once you do, add the smallest weight step you have already used on that exercise.',
      '<b>Dropping.</b> Only if the first, fresh set misses the bottom of the range two sessions running. Later sets falling short is fatigue, not a reason.',
      '<b>Stalled.</b> No better weight or reps (best set, or total reps at the working weight) for 5 weeks and at least 3 sessions. 3 to 5 weeks: to watch.',
      '<b>Causes.</b> It looks at your RPE, rep drop-off between sets, the size of the last jump, where you sit in the range, frequency and sets. Each cause shows its numbers and a confidence level. If there is none, it says so.',
      '<b>Odd data.</b> A +35% jump or a −18% drop that sticks is flagged for review (new machine, logging total instead of one side) and analysis starts from there.',
      '<b>You decide.</b> Nothing is written to Hevy until you tick each change and confirm. Your notes are kept; the coach line starts with 🤖 and is replaced on each update.',
    ],
    refsTitle: 'Evidence used',
    footer: 'Hevy Labs prototype. e1RM uses the Epley formula: weight × (1 + reps/30). Suggestions are guidance, not a substitute for a coach.',
    connTitle: 'Connect your Hevy account',
    connText: 'The hosted version connects with Hevy OAuth (scopes: read workouts, read and modify routines). The app secret lives only in the backend; your token stays in this tab. This preview cannot reach the internet, so only the demo works here.',
    connBackend: 'Backend URL', connClient: 'Hevy app client ID', connBtn: 'Connect with Hevy', connOut: 'Disconnect', connDemo: 'Back to demo',
    loading: 'Reading your workouts…',
    coachBy: (m, ex) => ex ? `Example note written by AI (${m}) from these numbers. With your account it is generated live.` : `Written by AI (${m}) from the numbers below only. Tap an exercise to see its data.`,
    coachLoading: 'The AI is writing your weekly note…', coachFail: 'Could not generate the coach note; everything else still works.',
    connectShort: 'Connect Hevy', connReady: 'This site is already set up: you only need to authorise access in Hevy.',
  },
};
const REFS = {
  refalo2024: 'Refalo et al. 2024, J Sports Sci 42(1): failure vs 1–2 RIR, same quad growth.',
  plotkin2022: 'Plotkin et al. 2022, PeerJ 10:e14142: adding reps or adding load, similar results.',
  lopez2021: 'Lopez et al. 2021, Med Sci Sports Exerc 53(6): growth similar across low, moderate and high loads near failure.',
  pelland2024: 'Pelland et al. 2024, SportRxiv preprint: volume drives growth with diminishing returns; frequency mainly spreads volume.',
  kassiano2022: 'Kassiano et al. 2022, J Strength Cond Res 36(6): vary exercises with a reason, not at random.',
  coleman2024: 'Coleman et al. 2024, PeerJ 12:e16777: a 1-week break did not cost muscle.',
};
let L = prefs.get('ov-lang') || (navigator.language?.startsWith('es') ? 'es' : 'en');
const t = () => T[L];
const fmtDate = (d) => new Date(d).toLocaleDateString(L === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short' });
const fill = (v, a) => (typeof v === 'function' ? v(a) : v);

// ---------------- state ----------------
const S = { mode: 'demo', workouts: [], routines: [], now: null, res: null, routineId: null, approved: new Set(), tab: 'next', coach: null, coachState: '' };

// ---------------- Hevy client (hosted version) ----------------
const cfg = { backend: prefs.get('ov-backend') || '', client: prefs.get('ov-client') || '', hosted: false };
const base = () => (cfg.backend || location.origin).replace(/\/$/, '');
const SCOPES = 'read-workout read-routine modify-routine';
async function api(path, opts = {}) {
  const r = await fetch(base() + '/api/hevy' + path, {
    ...opts, headers: { Authorization: 'Bearer ' + store.get('ov-token'), 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}
async function loadLive() {
  const since = Date.now() - 120 * 864e5; const workouts = [];
  for (let page = 1; page <= 30; page++) {
    const d = await api(`/v1/workouts?page=${page}&pageSize=10`);
    workouts.push(...d.workouts);
    if (page >= d.page_count || new Date(d.workouts.at(-1)?.start_time) < since) break;
  }
  const routines = [];
  for (let page = 1; page <= 10; page++) { const d = await api(`/v1/routines?page=${page}&pageSize=10`); routines.push(...d.routines); if (page >= d.page_count) break; }
  return { workouts, routines };
}
function startOAuth() {
  const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
  store.set('ov-state', state);
  const u = new URL('https://hevy.com/oauth/authorize');
  u.search = new URLSearchParams({ client_id: cfg.client, redirect_uri: location.origin + location.pathname, state }).toString();
  location.href = u.toString();
}
async function finishOAuth() {
  const q = new URLSearchParams(location.search);
  if (!q.get('code')) return false;
  history.replaceState(null, '', location.pathname);
  if (q.get('state') !== store.get('ov-state')) throw new Error('state mismatch');
  const r = await fetch(base() + '/api/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: q.get('code'), redirect_uri: location.origin + location.pathname }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status);
  store.set('ov-token', d.access_token); store.del('ov-state');
  return true;
}

// ---------------- render ----------------
// Spanish names for the exercises in the demo (Hevy itself returns names in the user's app language).
const NAMES_ES = { '1E42FD5F': 'Sentadilla hack (máquina)', '0EB695C9': 'Prensa horizontal (máquina)', 'B8127AD1': 'Curl femoral tumbado (máquina)',
  '72CFFAD5': 'Peso muerto rumano (mancuernas)', 'E05C2C38': 'Elevación de gemelos de pie (máquina)', '99D5F10E': 'Rueda abdominal',
  '6A6C31A5': 'Jalón al pecho (polea)', '6A8D3193': 'Remo en T con apoyo de pecho', '1E9A6B8E': 'Curl predicador (máquina)',
  'C315DC2A': 'Pájaros en polea', '07B38369': 'Press inclinado con mancuernas', '9930DF71': 'Press de hombros sentado (mancuernas)',
  '29472BE1': 'Fondos lastrados', '93A552C6': 'Jalón de tríceps (polea)', '422B08F1': 'Elevaciones laterales (mancuernas)',
  'C3BCABB3': 'Remo sentado en polea, agarre ancho' };
const nm = (key, title) => (L === 'es' && S.mode === 'demo' && NAMES_ES[key]) || title;
const svgI = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  increase: svgI('<path d="M12 19V5M5 12l7-7 7 7"/>'), decrease: svgI('<path d="M12 5v14M5 12l7 7 7-7"/>'),
  hold: svgI('<path d="M5 9h14M5 15h14"/>'), harder: svgI('<path d="M12 5v14M5 12h14"/>'),
  spark: svgI('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>'),
};
function renderHeader() {
  const c = S.res.counts;
  $('src').textContent = (S.mode === 'demo' ? t().src_demo : t().src_live(S.workouts.length))
    + (S.authError ? (L === 'es' ? ' · No se pudo conectar con Hevy: ' : ' · Could not connect to Hevy: ') + S.authError : '');
  $('headline').textContent = t().headline(c);
  $('lede').textContent = t().lede;
  $('tally').innerHTML = [['progressing', ''], ['watch', 'w'], ['stalled', 'st']]
    .map(([k, cl], i) => `<div class="${cl}"><strong>${c[k]}</strong><small>${t().tally[i]}</small></div>`).join('');
  document.querySelectorAll('nav [data-tab]').forEach((b, i) => { b.textContent = t().tabs[i]; b.setAttribute('aria-selected', b.dataset.tab === S.tab); });
  $('lang').textContent = L === 'es' ? 'EN' : 'ES';
  document.documentElement.lang = L;
  $('foot').textContent = t().footer + ' '; { const a = document.createElement('a'); a.href = './privacy.html'; a.textContent = L === 'es' ? 'Privacidad' : 'Privacy'; $('foot').appendChild(a); }
  $('write').textContent = t().write;
  const hc = $('hdr-connect'); hc.hidden = !cfg.hosted; hc.textContent = S.mode === 'live' ? t().connOut : t().connectShort; hc.className = S.mode === 'live' ? 'ghostbtn' : 'btn';
  $('t-connect').hidden = cfg.hosted;
}

function renderCoach() {
  const box = $('coach');
  if (S.coachState === 'loading') { box.innerHTML = `<p class="by">${esc(t().coachLoading)}</p>`; return; }
  if (S.coachState === 'error') { box.innerHTML = `<p class="by">${esc(t().coachFail)}</p>`; return; }
  const c = S.coach; if (!c) { box.innerHTML = ''; return; }
  const note = c.example ? c[L] : c;
  const names = new Map(S.res.exercises.map((a) => [a.key, nm(a.key, a.title)]));
  const para = (p) => `<p>${esc(p.text)}</p>` +
    (p.refs.length ? `<div class="refs-row">${p.refs.filter((r) => names.has(r)).map((r) => `<button class="ref-chip" data-ref="${esc(r)}">${esc(names.get(r))}</button>`).join('')}</div>` : '');
  const [first, ...rest] = note.paragraphs;
  box.innerHTML = `<div class="lbl">${ICON.spark}${esc(t().coachLbl)}</div><h2>${esc(note.headline)}</h2>` + (first ? para(first) : '') +
    (rest.length ? `<details class="more"><summary>${esc(t().readAll)}</summary>${rest.map(para).join('')}<p class="by">${esc(t().coachBy(c.model || 'AI', !!c.example))}</p></details>`
      : `<p class="by">${esc(t().coachBy(c.model || 'AI', !!c.example))}</p>`);
}

function jumpTo(key) {
  const a = S.res.exercises.find((x) => x.key === key); if (!a) return;
  if (a.status !== 'progressing') S.tab = 'stall';
  else { S.tab = 'next'; const r = S.routines.find((x) => x.exercises?.some((e) => e.exercise_template_id === key)); if (r) S.routineId = r.id; }
  render();
  const el = document.querySelector(`#v-${S.tab} [data-key="${CSS.escape(key)}"]`);
  if (el) { el.classList.add('hl'); el.scrollIntoView({ block: 'center' }); setTimeout(() => el.classList.remove('hl'), 2400); }
}

function routineRows() {
  const r = S.routines.find((x) => x.id === S.routineId);
  if (!r) return [];
  const byKey = new Map(S.res.exercises.map((a) => [a.key, a]));
  return r.exercises.map((ex) => ({ ex, a: byKey.get(ex.exercise_template_id) })).filter((x) => x.a);
}

function renderNext() {
  $('deload').innerHTML = S.res.deload ? `<div class="banner">${esc(t().deload(S.res.deload.exercises))}<div class="ref">${esc(REFS.coleman2024)}</div></div>` : '';
  $('routines').innerHTML = S.routines.filter((r) => r.exercises?.length).map((r) =>
    `<button class="chip" data-r="${esc(r.id)}" aria-pressed="${r.id === S.routineId}">${esc(r.title)}</button>`).join('');
  const rows = routineRows();
  $('rows').innerHTML = rows.map(({ a }) => {
    const flags = [a.next.bigStep ? t().bigStep(a.next.bigStep, a) : '', a.range.inferred ? t().inferred : '', a.anomaly ? t().anomaly(a.anomaly) : '']
      .filter(Boolean).map((f) => `<p class="flag">${esc(f)}</p>`).join('');
    const n = Math.max(a.next.reps.length, a.last.reps.length);
    const wNow = a.action === 'harder' ? '+' : kg(a.next.weight);
    const wCls = a.action === 'increase' ? 'up' : a.action === 'decrease' ? 'down' : '';
    const body = Array.from({ length: n }, (_, i) => {
      const pr = a.last.reps[i], nr = a.next.reps[i];
      return `<tr><td>${i + 1}</td><td class="prev">${pr != null ? `${esc(kg(a.last.weight))} kg × ${esc(pr)}` : '–'}</td>
        <td class="now ${wCls}">${nr != null ? esc(wNow) : ''}</td><td class="now${nr != null && pr != null && nr > pr && !wCls ? ' up' : ''}">${nr != null ? esc(nr) : ''}</td></tr>`;
    }).join('');
    const c = t().cols;
    return `<article class="ex" data-key="${esc(a.key)}">
      <div class="ex-h"><span class="ico ${a.action}">${ICON[a.action]}</span>
        <div class="ex-t"><b>${esc(nm(a.key, a.title))}</b><span class="${a.action}"><em>${esc(t().act[a.action])}</em> · ${esc(a.range.lo)}–${esc(a.range.hi)} ${t().reps} · ${esc(t().rir[a.rir])}</span></div>
        <label class="sw"><span>${t().apply}</span><input type="checkbox" role="switch" data-k="${esc(a.key)}" ${S.approved.has(a.key) ? 'checked' : ''} aria-label="${esc(t().apply + ': ' + nm(a.key, a.title))}"></label></div>
      <table class="sets"><thead><tr><th>${c[0]}</th><th>${c[1]} · ${fmtDate(a.last.date)}</th><th>${c[2]}</th><th>${c[3]}</th></tr></thead><tbody>${body}</tbody></table>
      <p class="why">${esc(t().why[a.action](a))}</p>${flags}
    </article>`;
  }).join('');
  const n = rows.filter(({ a }) => S.approved.has(a.key)).length;
  $('sel').textContent = t().selected(n);
  $('write').disabled = !n;
}

function spark(a) {
  const pts = a.timeline; if (pts.length < 2) return '';
  const W = 320, H = 120, p = 8;
  const ys = pts.map((x) => x.e1rm), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const t0 = +pts[0].date, t1 = +pts.at(-1).date || t0 + 1;
  const X = (d) => p + ((+d - t0) / (t1 - t0 || 1)) * (W - 2 * p), Y = (v) => H - p - ((v - lo) / span) * (H - 2 * p);
  const path = pts.map((x, i) => `${i ? 'L' : 'M'}${X(x.date).toFixed(1)},${Y(x.e1rm).toFixed(1)}`).join('');
  const sx = X(a.lastProgress);
  const stuck = pts.filter((x) => +x.date >= +a.lastProgress);
  const sp = stuck.map((x, i) => `${i ? 'L' : 'M'}${X(x.date).toFixed(1)},${Y(x.e1rm).toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(a.bodyweight ? t().sparkBw : t().spark)}">
    <rect x="${sx}" y="0" width="${W - sx}" height="${H}" fill="var(--soft)"/>
    <path d="${path}" fill="none" stroke="var(--grey)" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path d="${sp}" fill="none" stroke="var(--red)" stroke-width="3" vector-effect="non-scaling-stroke"/>
    ${pts.map((x) => `<circle cx="${X(x.date)}" cy="${Y(x.e1rm)}" r="2.5" fill="${x.progress ? 'var(--ink)' : 'var(--grey)'}"/>`).join('')}
  </svg><div class="muted">${esc(a.bodyweight ? t().sparkBw : t().spark)} · ${kg(lo)}–${kg(hi)} ${a.bodyweight ? t().reps : 'kg'}</div>`;
}

function renderStalls() {
  const list = S.res.exercises.filter((a) => a.status !== 'progressing').sort((x, y) => (y.status === 'stalled') - (x.status === 'stalled') || y.weeksSince - x.weeksSince);
  const cause = (c) => { const [title, ev, fix] = t().cause[c.code];
    return `<div class="cause"><b>${esc(title)} <span class="conf">· ${esc(t().conf[c.confidence])}</span></b>
      <p class="ev">${esc(ev(c.evidence))}</p><p class="fix">${esc(fill(fix, c.evidence))}</p><div class="ref">${esc(REFS[c.ref] || '')}</div></div>`; };
  $('stalls').innerHTML = `<h2 class="sec">${t().stallTitle}</h2>` + (list.length ? list.map((a) => `
    <article class="card ${a.status}" data-key="${esc(a.key)}">
      <div class="card-h"><h3>${esc(nm(a.key, a.title))}</h3><span class="badge">${esc(t().weeks(a.weeksSince, a))}</span></div>
      <div class="meta">${esc(t().last)}: ${esc(kg(a.last.weight))} kg × ${esc(a.last.reps.join('/'))} · ${esc(t().sessions(a.sinceProgress))} · ${esc(a.range.lo)}–${esc(a.range.hi)} ${t().reps}</div>
      ${a.anomaly ? `<p class="flag">${esc(t().anomaly(a.anomaly))}</p>` : ''}
      <div class="grid2"><div>${spark(a)}</div><div>${a.causes.length ? cause(a.causes[0]) : ''}
        ${a.causes.length > 1 ? `<details class="more"><summary>${esc(t().more(a.causes.length - 1))}</summary>${a.causes.slice(1).map(cause).join('')}</details>` : ''}</div></div>
    </article>`).join('') : `<p>${t().stallNone}</p>`);
}

function renderHow() {
  $('how').innerHTML = `<h2 class="sec">${t().howTitle}</h2><ul class="rules">${t().how.map((x) => `<li>${x}</li>`).join('')}</ul>
    <h3 style="margin-top:22px">${t().refsTitle}</h3><ul class="refs">${Object.values(REFS).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
}

function renderConnect() {
  const live = S.mode === 'live';
  $('connect').innerHTML = `<div class="card"><h2 class="sec" style="margin-top:0">${t().connTitle}</h2><p class="muted">${cfg.hosted ? t().connReady : t().connText}</p>
    <div class="connect" ${cfg.hosted ? 'hidden' : ''}>
      <label class="f">${t().connBackend}<input type="url" id="cfg-backend" value="${esc(cfg.backend)}" placeholder="https://overload.example.workers.dev"></label>
      <label class="f">${t().connClient}<input type="text" id="cfg-client" value="${esc(cfg.client)}" autocomplete="off"></label>
    </div>
    <p style="display:flex;gap:12px;flex-wrap:wrap;margin-top:16px">
      <button class="btn" id="oauth">${t().connBtn}</button>
      ${live ? `<button class="btn sec" id="logout">${t().connOut}</button>` : ''}
    </p></div>`;
}

function render() {
  renderHeader(); renderCoach(); renderNext(); renderStalls(); renderHow(); renderConnect();
  for (const k of ['next', 'stall', 'how', 'connect']) $('v-' + k).hidden = S.tab !== k;
  $('bar').hidden = S.tab !== 'next';
}

// ---------------- write-back ----------------
function showPreview() {
  const r = S.routines.find((x) => x.id === S.routineId);
  const keys = new Set(routineRows().filter(({ a }) => S.approved.has(a.key)).map(({ a }) => a.key));
  const patch = buildRoutinePatch(r, S.res, keys, (a) => t().note(a));
  const box = $('preview'); box.hidden = false;
  if (!patch.changes.length) { box.textContent = t().noChanges; return; }
  const json = JSON.stringify(patch.body, null, 2);
  box.innerHTML = `<h3>${esc(t().prevTitle(patch.title))}</h3><p class="muted">${S.mode === 'demo' ? t().prevDemo : t().prevLive}</p>
    <ul class="diff">${patch.changes.map((c) => `<li><b>${esc(nm(c.key, c.title))}</b>: ${c.from === c.to ? esc(kg(c.to)) + ' kg' : `${esc(kg(c.from))} → <b>${esc(kg(c.to))} kg</b>`}<span class="note">🤖 ${esc(c.note)}</span></li>`).join('')}</ul>
    <div class="acts">
      ${S.mode === 'live' ? `<button class="btn" id="confirm">${t().confirm}</button>` : ''}
      <button class="btn sec" id="copy">${t().copy}</button><span class="muted" id="wmsg"></span></div>
    <details class="json"><summary>${esc(t().jsonLbl)}</summary><pre id="json"></pre></details>`;
  $('json').textContent = json;
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(json); $('wmsg').textContent = t().copied; } catch {} };
  if ($('confirm')) $('confirm').onclick = async () => {
    try { await api(`/v1/routines/${encodeURIComponent(patch.routineId)}`, { method: 'PUT', body: JSON.stringify(patch.body) });
      $('wmsg').textContent = t().done; await boot(true);
    } catch (e) { $('wmsg').textContent = t().fail(e.message); }
  };
  box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

// ---------------- events ----------------
document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]'); if (tab) { S.tab = tab.dataset.tab; location.hash = S.tab === 'next' ? '' : S.tab; render(); const nv = document.querySelector('nav'); if (scrollY > nv.offsetTop) scrollTo({ top: nv.offsetTop }); return; }
  const chip = e.target.closest('[data-r]'); if (chip) { S.routineId = chip.dataset.r; $('preview').hidden = true; render(); return; }
  if (e.target.id === 'lang') { L = L === 'es' ? 'en' : 'es'; prefs.set('ov-lang', L); render(); if (S.mode === 'live') loadCoach(); return; }
  if (e.target.id === 'write') { showPreview(); return; }
  const ref = e.target.closest('[data-ref]'); if (ref) { jumpTo(ref.dataset.ref); return; }
  if (e.target.id === 'hdr-connect') { if (S.mode === 'live') { store.del('ov-token'); boot(); } else startOAuth(); return; }
  if (e.target.id === 'oauth') {
    if (!cfg.hosted) { cfg.backend = $('cfg-backend').value.trim(); cfg.client = $('cfg-client').value.trim(); prefs.set('ov-backend', cfg.backend); prefs.set('ov-client', cfg.client); }
    if (cfg.client) startOAuth(); return;
  }
  if (e.target.id === 'logout') { store.del('ov-token'); boot(); }
});
document.addEventListener('change', (e) => {
  const k = e.target.dataset?.k; if (!k) return;
  e.target.checked ? S.approved.add(k) : S.approved.delete(k);
  $('preview').hidden = true; renderNext();
});
addEventListener('hashchange', () => { const h = location.hash.slice(1); S.tab = ['stall', 'how', 'connect'].includes(h) ? h : 'next'; render(); });
addEventListener('claude:export', (e) => e.detail?.setRows?.('#rows', routineRows().map(({ a }) => ({
  Exercise: nm(a.key, a.title), Action: t().act[a.action], Weight: kg(a.next.weight), Reps: a.next.reps.join('/'), Why: t().why[a.action](a) }))));

// ---------------- boot ----------------
async function loadConfig() {
  try {
    const r = await fetch(base() + '/api/config'); if (!r.ok) return;
    const d = await r.json(); if (d.client_id) { cfg.client = d.client_id; cfg.hosted = !cfg.backend; cfg.coach = d.coach; }
  } catch { /* preview or static hosting without the Worker: demo only */ }
}
async function loadCoach() {
  if (S.mode === 'demo') { try { S.coach = await fetch('./demo-coach.json').then((x) => x.json()); } catch { S.coach = null; } S.coachState = ''; return; }
  if (!cfg.coach && cfg.hosted) return;
  S.coachState = 'loading'; renderCoach();
  try {
    const r = await fetch(base() + '/api/coach', { method: 'POST', headers: { Authorization: 'Bearer ' + store.get('ov-token'), 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: L }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status);
    S.coach = d; S.coachState = '';
  } catch (err) { console.warn(err); S.coachState = 'error'; }
  renderCoach();
}

async function boot(keepTab) {
  await loadConfig();
  S.authError = null;
  try { if (await finishOAuth()) S.mode = 'live'; } catch (err) { console.warn(err); S.authError = String(err.message || err); }
  if (store.get('ov-token') && (cfg.backend || cfg.hosted)) {
    try { $('src').textContent = t().loading; const d = await loadLive(); Object.assign(S, d, { mode: 'live', now: new Date() }); }
    catch (err) { console.warn(err); store.del('ov-token'); S.mode = 'demo'; }
  } else S.mode = 'demo';
  if (S.mode === 'demo') {
    const [w, r] = await Promise.all([fetch('./demo-workouts.json').then((x) => x.json()), fetch('./demo-routines.json').then((x) => x.json())]);
    Object.assign(S, { workouts: w, routines: r, now: new Date('2026-12-14T08:00:00+01:00') });
  }
  S.res = analyze({ workouts: S.workouts, routines: S.routines, now: S.now });
  if (!S.routines.some((r) => r.id === S.routineId)) S.routineId = S.routines.find((r) => r.exercises?.length)?.id;
  // pre-approve every change that moves the weight; holds stay unticked
  S.approved = new Set(S.res.exercises.filter((a) => a.action === 'increase' || a.action === 'decrease').map((a) => a.key));
  if (!keepTab) { const h = location.hash.slice(1); S.tab = ['stall', 'how', 'connect'].includes(h) ? h : 'next'; }
  render();
  loadCoach().then(() => renderCoach());
}
boot();
}
