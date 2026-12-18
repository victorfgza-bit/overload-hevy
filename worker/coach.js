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

export async function coachNote(env, facts, lang) {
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
  const note = JSON.parse(text);
  const ids = new Set(facts.exercises.map((e) => e.id));
  note.paragraphs = note.paragraphs.map((p) => ({ text: p.text, refs: p.refs.filter((r) => ids.has(r)) }));
  return { ...note, model: res.model };
}
