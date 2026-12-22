import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, collectEvidence, sanitize, generateDay, buildPrompt } from '../scripts/lib/ingest-ai.mjs';

const site = { year: 2026, timezone: 'Australia/Sydney' };
const DATE = '2026-12-05';
const A = 'https://news.example.com/acme-breach';
const B = 'https://news.example.com/bolt-leak/';

const search = (q) => ({ type: 'server_tool_use', name: 'web_search', input: { query: q } });
const results = (...urls) => ({ type: 'web_search_tool_result', content: urls.map((url) => ({ type: 'web_search_result', url, title: 't' })) });
const say = (obj) => ({ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) });
const item = (o = {}) => ({ org: 'Acme', records: 1000, data: 'Emails', via: 'phishing', spice: 2, source: A, ...o });

/** A client whose responses are scripted. Records each request's messages for assertions. */
function fake(...responses) {
  const calls = [];
  return {
    calls,
    beta: { messages: { stream: (params) => { calls.push(structuredClone(params)); const r = responses.shift(); assert.ok(r, 'unexpected extra API call'); return { finalMessage: async () => r }; } } },
  };
}
const end = (...content) => ({ stop_reason: 'end_turn', content, usage: { input_tokens: 10, output_tokens: 5 } });

test('extractJson tolerates code fences and surrounding prose', () => {
  assert.deepEqual(extractJson('{"breaches":[]}'), { breaches: [] });
  assert.deepEqual(extractJson('Here you go:\n```json\n{"breaches":[]}\n```'), { breaches: [] });
  assert.throws(() => extractJson('no json here'));
});

test('collectEvidence gathers search result and citation URLs, and counts searches', () => {
  const ev = collectEvidence([search('a'), results(A + '#frag', B), { type: 'text', text: 'x', citations: [{ type: 'web_search_result_location', url: 'https://c.example.com/' }] }]);
  assert.equal(ev.searches, 1);
  assert.ok(ev.urls.has(A) && ev.urls.has(B.replace(/\/$/, '')) && ev.urls.has('https://c.example.com'));
});

test('sanitize drops items whose source was never in the search results (no invented links)', () => {
  const { entry, dropped } = sanitize({ breaches: [item(), item({ org: 'Ghost', source: 'https://made.up/story' })] }, { date: DATE, evidenceUrls: new Set([A]), maxBreaches: 10, site });
  assert.deepEqual(entry.breaches.map((b) => b.org), ['Acme']);
  assert.match(dropped[0], /not in the search results/);
});

test('sanitize rejects non-https, bad spice and duplicates; clips long text; fixes record counts', () => {
  const ev = new Set([A, 'http://insecure.example.com/x']);
  const long = 'x'.repeat(500);
  const { entry, dropped } = sanitize({
    breaches: [
      item({ org: 'Plain', source: 'http://insecure.example.com/x' }),
      item({ org: 'BadSpice', spice: 9 }),
      item({ org: 'Longwinded', data: long, records: '1,234.6' }),
      item({ org: 'longwinded' }),
      item({ org: 'Unknown count', records: 'lots' }),
    ],
  }, { date: DATE, evidenceUrls: ev, maxBreaches: 10, site });
  assert.deepEqual(entry.breaches.map((b) => b.org), ['Longwinded', 'Unknown count']);
  assert.ok(entry.breaches[0].data.length <= 160);
  assert.equal(entry.breaches[0].records, 1235);
  assert.equal(entry.breaches[1].records, null);
  assert.equal(dropped.length, 3);
});

test('sanitize caps the number of items', () => {
  const many = Array.from({ length: 6 }, (_, i) => item({ org: `Org ${i}` }));
  const { entry } = sanitize({ breaches: many }, { date: DATE, evidenceUrls: new Set([A]), maxBreaches: 3, site });
  assert.equal(entry.breaches.length, 3);
});

test('generateDay: happy path, one search turn', async () => {
  const client = fake(end(search('q1'), results(A, B), say({ breaches: [item(), item({ org: 'Bolt', source: B, spice: 4 })] })));
  const r = await generateDay({ client, date: DATE, site });
  assert.equal(r.entry.date, DATE);
  assert.deepEqual(r.entry.breaches.map((b) => b.org), ['Acme', 'Bolt']);
  assert.equal(r.searches, 1);
  assert.equal(r.usage.output, 5);
  const p = client.calls[0];
  assert.equal(p.model, 'claude-opus-5-6');
  assert.equal(p.tools[0].type, 'web_search_20260318');
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
  assert.match(p.messages[0].content, /Saturday 5 December 2026/);
});

test('generateDay: resumes after pause_turn and keeps evidence from earlier turns', async () => {
  const client = fake(
    { stop_reason: 'pause_turn', content: [search('q1'), results(A)], usage: {} },
    end(say({ breaches: [item()] })),
  );
  const r = await generateDay({ client, date: DATE, site });
  assert.equal(r.entry.breaches.length, 1);
  assert.equal(client.calls[1].messages.length, 2);
  assert.equal(client.calls[1].messages[1].role, 'assistant');
});

test('generateDay: one repair attempt for unusable JSON, then success', async () => {
  const client = fake(
    end(search('q'), results(A), say('Sorry, here are some breaches I found!')),
    end(say({ breaches: [item()] })),
  );
  const r = await generateDay({ client, date: DATE, site });
  assert.equal(r.entry.breaches.length, 1);
  assert.match(client.calls[1].messages.at(-1).content, /could not be used/);
});

test('generateDay: gives up after a second unusable reply', async () => {
  const client = fake(end(search('q'), say('nope')), end(say('still nope')));
  await assert.rejects(generateDay({ client, date: DATE, site }), /unusable twice/);
});

test('generateDay: refuses to publish when no web search ever ran', async () => {
  await assert.rejects(generateDay({ client: fake(end(say({ breaches: [] }))), date: DATE, site }), /did not run any web searches/);
});

test('generateDay: a genuinely quiet day (searched, found nothing) is allowed', async () => {
  const r = await generateDay({ client: fake(end(search('q'), results(A), say({ breaches: [] }))), date: DATE, site });
  assert.deepEqual(r.entry.breaches, []);
});

test('generateDay: fails rather than publish a quiet day when every item was dropped', async () => {
  const client = fake(end(search('q'), results(A), say({ breaches: [item({ source: 'https://made.up/x' })] })));
  await assert.rejects(generateDay({ client, date: DATE, site }), /all 1 items were dropped/);
});

test('generateDay: surfaces refusals and truncation as errors', async () => {
  await assert.rejects(generateDay({ client: fake({ stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [], usage: {} }), date: DATE, site }), /declined.*cyber/);
  await assert.rejects(generateDay({ client: fake({ stop_reason: 'max_tokens', content: [], usage: {} }), date: DATE, site }), /cut off/);
});

test('generateDay: fallbacks can be switched off', async () => {
  const client = fake(end(search('q'), results(A), say({ breaches: [] })));
  await generateDay({ client, date: DATE, site, cfg: { fallbacks: false, model: 'claude-sonnet-5-6' } });
  assert.equal(client.calls[0].fallbacks, undefined);
  assert.equal(client.calls[0].model, 'claude-sonnet-5-6');
});

test('buildPrompt names the day, focus and limit', () => {
  const p = buildPrompt({ date: DATE, focus: 'Australia', maxBreaches: 7, timezone: 'Australia/Sydney' });
  assert.match(p, /5 December 2026/); assert.match(p, /Australia/); assert.match(p, /at most 7/);
});
