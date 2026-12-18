// AI coach note: Claude turns the engine's facts into a short weekly note.
// The model never sees raw workouts, only coachFacts(); each paragraph must cite the exercise ids it relies on,
// and the app links every paragraph back to those exercises, so nothing is unverifiable.
import Anthropic from '@anthropic-ai/sdk';

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['headline', 'paragraphs'],
  properties: {
    headline: { type: 'string' },
    paragraphs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'refs'],
      properties: { text: { type: 'string' }, refs: { type: 'array', items: { type: 'string' } } } } },
  },
};

const SYSTEM = `You are a strength coach writing a short weekly note for a lifter who logs workouts in Hevy.
You receive the output of a deterministic progression engine as JSON. Rules:
- Use only facts present in the JSON. Never invent numbers, exercises, injuries, sleep, diet or goals.
- Every paragraph lists in "refs" the exercise ids whose facts it uses (at least one, unless it only restates counts).
- Lead with the single most useful thing to do this week. Then at most 3 more paragraphs: stalled lifts and their likely cause, weights going up, any data flag the lifter must check.
- Keep the engine's decisions; you explain them, you do not change them. If a cause has low confidence, say so.
- Plain, direct, encouraging but not hype. No emojis. Max 120 words in total.
- Write in the language given in "lang".`;

// Free path: Cloudflare Workers AI (10,000 free Neurons/day on Workers Free; a note costs ~60-160, and past the
// allowance requests just fail until 00:00 UTC, nothing is billed). Used when no ANTHROPIC_API_KEY is set.
const FREE_MODEL = '@cf/google/gemma-4-26b-a4b-it';

function parseNote(out) {
  let v = out?.response ?? out?.choices?.[0]?.message?.content ?? out;
  if (typeof v === 'string') {
    const m = v.replace(/```(?:json)?/g, '').match(/\{[\s\S]*\}/);
    if (!m) { const c = out?.choices?.[0]; throw new Error('no JSON in model output: ' + JSON.stringify({ fr: c?.finish_reason, keys: Object.keys(c?.message || {}), content: String(c?.message?.content ?? out?.response ?? '').slice(0, 300), usage: out?.usage })); }
    v = JSON.parse(m[0]);
  }
  if (v === out) throw new Error('unknown model output: ' + JSON.stringify(out).slice(0, 600));
  if (!v || typeof v.headline !== 'string' || !Array.isArray(v.paragraphs)) throw new Error('bad note shape');
  return v;
}

function clean(note, facts) {
  const ids = new Set(facts.exercises.map((e) => e.id));
  return {
    headline: String(note.headline).slice(0, 200),
    paragraphs: note.paragraphs.slice(0, 4).map((p) => ({ text: String(p.text || ''), refs: (Array.isArray(p.refs) ? p.refs : []).filter((r) => ids.has(r)) })).filter((p) => p.text),
  };
}

async function freeNote(env, facts, lang) {
  const messages = [
    { role: 'system', content: SYSTEM + '\nReply with only a JSON object: {"headline": string, "paragraphs": [{"text": string, "refs": [exercise id, ...]}]}.' },
    { role: 'user', content: JSON.stringify({ lang, ...facts }) },
  ];
  const base = { messages, max_completion_tokens: 4000, temperature: 0.3, chat_template_kwargs: { enable_thinking: false } };
  let out;
  try { out = await env.AI.run(FREE_MODEL, { ...base, response_format: { type: 'json_schema', json_schema: SCHEMA } }); }
  catch { out = await env.AI.run(FREE_MODEL, base); }
  return { ...clean(parseNote(out), facts), model: FREE_MODEL.split('/').pop() };
}

export async function coachNote(env, facts, lang) {
  if (!env.ANTHROPIC_API_KEY) return freeNote(env, facts, lang);
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: JSON.stringify({ lang, ...facts }) }],
  });
  if (res.stop_reason === 'refusal') throw new Error('the model declined to write the note');
  const text = res.content.find((b) => b.type === 'text')?.text;
  return { ...clean(JSON.parse(text), facts), model: res.model };
}
