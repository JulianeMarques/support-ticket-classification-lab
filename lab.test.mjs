import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LABELS, ENDPOINT, buildPrompt, validateTickets, parseLabel, evaluate, makeClaudePredictor } from './lab.mjs';

const tickets = JSON.parse(await readFile(new URL('./tickets.json', import.meta.url), 'utf8'));

test('the six fictional tickets cover each class twice', () => {
  const rows = validateTickets(tickets);
  assert.equal(rows.length, 6);
  for (const label of LABELS) assert.equal(rows.filter(r => r.expected_category === label).length, 2);
});

test('malformed and duplicate rows are rejected', () => {
  for (const invalid of [null, [], [{}], [{ text: ' ', expected_category: 'billing' }], [{ text: 'x', expected_category: 'unknown' }], [tickets[0], tickets[0]]]) {
    assert.throws(() => validateTickets(invalid));
  }
});

test('the revised prompt differs by the account-access rule only', () => {
  const text = tickets[0].text;
  const revised = buildPrompt(text, 'revised');
  const rule = 'Use account_access when the main problem is signing in, recovering an account, or completing account verification, even if it sounds like a technical failure.';
  assert.ok(revised.includes(rule));
  assert.equal(revised.replace(`${rule}\n\n`, ''), buildPrompt(text, 'baseline'));
  assert.throws(() => buildPrompt(text, 'unknown'), /variant/);
});

test('parsing accepts a single known label, not explanations or markup', () => {
  assert.equal(parseLabel(' billing\n'), 'billing');
  for (const value of ['Billing', 'billing.', '`billing`', 'billing\naccount_access', null]) assert.equal(parseLabel(value), null);
});

test('scoring keeps labels out of predictor inputs and counts malformed answers as misses', async () => {
  const seen = [];
  const answers = ['technical_issue', 'account_access', 'billing', 'billing because', 'technical_issue', 'technical_issue'];
  const result = await evaluate(tickets, (...args) => { seen.push(args); return answers.shift(); });
  assert.deepEqual(seen, tickets.map(({ text }) => [text]));
  assert.equal(result.correct, 4);
  assert.equal(result.total, 6);
  assert.equal(result.results[3].actual, null);
});

test('the Claude adapter sends only the prompt and parses a mocked Messages response', async () => {
  const predict = makeClaudePredictor({ apiKey: 'fake-test-key', model: 'fake-test-model', variant: 'revised', fetchImpl: async (url, options) => {
    assert.equal(url, ENDPOINT);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['x-api-key'], 'fake-test-key');
    assert.equal(options.headers['anthropic-version'], '2023-06-01');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'fake-test-model');
    assert.deepEqual(body.messages, [{ role: 'user', content: buildPrompt(tickets[0].text, 'revised') }]);
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'account_access' }] }));
  } });
  assert.equal(await predict(tickets[0].text), 'account_access');
});

test('the Claude adapter does not expose provider error bodies or score truncated output', async () => {
  const setup = { apiKey: 'fake-test-key', model: 'fake-test-model', variant: 'baseline' };
  await assert.rejects(makeClaudePredictor({ ...setup, fetchImpl: async () => new Response('do not log', { status: 429 }) })('ticket'), { message: 'Claude API request failed (HTTP 429)' });
  const predict = makeClaudePredictor({ ...setup, fetchImpl: async () => new Response(JSON.stringify({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'billing' }] })) });
  assert.equal(await predict('ticket'), null);
});

test('the CLI runs offline without credentials and rejects live mode without them', () => {
  const path = new URL('./lab.mjs', import.meta.url);
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_MODEL;
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(path), ...args], { env, encoding: 'utf8' });
  const offline = run('offline');
  assert.equal(offline.status, 0, offline.stderr);
  assert.equal(JSON.parse(offline.stdout).correct, 5);
  const live = run('live', 'revised');
  assert.equal(live.status, 1);
  assert.match(live.stderr, /Set ANTHROPIC_API_KEY and ANTHROPIC_MODEL/);
});


test('the described prompt adds exactly one guide after the account-access rule', () => {
  const text = tickets[4].text;
  const described = buildPrompt(text, 'described');
  const sections = described.split('\n\n');
  assert.equal(sections.length, 4);
  assert.deepEqual(sections[2].split('\n').map(line => line.split(':')[0]), ['Label meanings', '- account_access', '- billing', '- technical_issue']);
  assert.equal(sections.filter((_, i) => i !== 2).join('\n\n'), buildPrompt(text, 'revised'));
});
