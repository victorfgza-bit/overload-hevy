// Overload backend (one Cloudflare Worker, free tier). It also serves the web app from ../src (static assets).
// - POST /api/token  : exchanges the OAuth code for a token. The client secret never leaves here.
// - /api/hevy/v1/... : thin proxy to api.hevyapp.com (the browser cannot call it directly because of CORS).
//   Only the endpoints the app needs are allowed.
// - POST /api/coach  : reads the user's Hevy data with their token, runs the same engine as the app,
//   and asks Claude for a short note built only from the engine's facts.
// Secrets: HEVY_CLIENT_ID, HEVY_CLIENT_SECRET, optional ANTHROPIC_API_KEY (else the free Workers AI binding AI). Var: ALLOWED_ORIGIN (the app's URL origin).
// Stores nothing: no database, no logs of workout data.
import { analyze, coachFacts } from '../src/engine.js';
import { coachNote } from './coach.js';

const HEVY_TOKEN_URL = 'https://hevy.com/api/token'; // verified against developers.hevy.com/authentication (18 Dec 2026)
const HEVY_API = 'https://api.hevyapp.com';
const ALLOWED = [
  ['GET', /^\/v1\/workouts$/],
  ['GET', /^\/v1\/routines$/],
  ['GET', /^\/v1\/exercise_templates(\/[\w-]+)?$/],
  ['PUT', /^\/v1\/routines\/[\w-]+$/],
];

const cors = (env) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  Vary: 'Origin',
});
const json = (env, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(env) } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.ALLOWED_ORIGIN) return json(env, { error: 'origin not allowed' }, 403);

    if (url.pathname === '/api/token' && request.method === 'POST') {
      const { code, redirect_uri } = await request.json().catch(() => ({}));
      if (!code || !redirect_uri) return json(env, { error: 'code and redirect_uri are required' }, 400);
      const r = await fetch(HEVY_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: env.HEVY_CLIENT_ID, client_secret: env.HEVY_CLIENT_SECRET }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json(env, { error: d.error_description || d.error || 'token exchange failed' }, r.status);
      return json(env, { access_token: d.access_token, expires_in: d.expires_in, scope: d.scope });
    }

    if (url.pathname.startsWith('/api/hevy/')) {
      const path = url.pathname.slice('/api/hevy'.length);
      if (!ALLOWED.some(([m, re]) => m === request.method && re.test(path))) return json(env, { error: 'endpoint not allowed' }, 404);
      const auth = request.headers.get('Authorization');
      if (!auth) return json(env, { error: 'missing token' }, 401);
      const r = await fetch(HEVY_API + path + url.search, {
        method: request.method,
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: request.method === 'PUT' ? await request.text() : undefined,
      });
      return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...cors(env) } });
    }

    if (url.pathname === '/api/config' && request.method === 'GET') {
      return json(env, { client_id: env.HEVY_CLIENT_ID, scopes: 'read-workout read-routine modify-routine', coach: !!(env.ANTHROPIC_API_KEY || env.AI) });
    }

    if (url.pathname === '/api/coach' && request.method === 'POST') {
      const auth = request.headers.get('Authorization');
      if (!auth) return json(env, { error: 'missing token' }, 401);
      const { lang = 'en' } = await request.json().catch(() => ({}));
      const key = (await sha256(auth)) + ':' + (lang === 'es' ? 'es' : 'en');
      const hit = NOTES.get(key);
      if (hit && Date.now() - hit.at < 6 * 3600e3) return json(env, hit.note); // one note per user per 6 h keeps the cost bounded
      try {
        const data = await loadHevy(auth);
        const res = analyze({ ...data, now: new Date() });
        const note = await coachNote(env, coachFacts(res), lang === 'es' ? 'es' : 'en');
        NOTES.set(key, { at: Date.now(), note });
        return json(env, note);
      } catch (e) {
        return json(env, { error: String(e.message || e).slice(0, 200) }, 502);
      }
    }

    return json(env, { name: 'overload-backend', endpoints: ['POST /api/token', 'GET|PUT /api/hevy/v1/...', 'POST /api/coach'] });
  },
};

const NOTES = new Map(); // isolate-local cache, lost on restart by design

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hevy(auth, path) {
  const r = await fetch(HEVY_API + path, { headers: { Authorization: auth } });
  if (!r.ok) throw new Error(`Hevy ${r.status}`);
  return r.json();
}

// Same window as the app: up to ~120 days of workouts, all routines.
async function loadHevy(auth) {
  const since = Date.now() - 120 * 864e5; const workouts = [];
  for (let page = 1; page <= 30; page++) {
    const d = await hevy(auth, `/v1/workouts?page=${page}&pageSize=10`);
    workouts.push(...d.workouts);
    if (page >= d.page_count || new Date(d.workouts.at(-1)?.start_time) < since) break;
  }
  const routines = [];
  for (let page = 1; page <= 10; page++) { const d = await hevy(auth, `/v1/routines?page=${page}&pageSize=10`); routines.push(...d.routines); if (page >= d.page_count) break; }
  return { workouts, routines };
}
