import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPrompt } from '../lab.mjs';
import { DEFAULT_MODEL, options, localBaseUrl, assertModelAvailable, makeOllamaPredictor } from './ollama.mjs';
import { scoreRun } from './score.mjs';

const read = async name => readFile(new URL(name, import.meta.url), 'utf8');
const json = body => new Response(JSON.stringify(body));
const reply = (content, extra = {}) => json({ model: DEFAULT_MODEL, done: true, done_reason: 'stop', message: { content }, total_duration: 2e9, ...extra });

test('only loopback ports from 1 to 65535 are accepted', () => {
  assert.equal(localBaseUrl(11439), 'http://127.0.0.1:11439');
  for (const bad of ['0', '65536', 'abc', 'example.com:80', '-1']) assert.throws(() => localBaseUrl(bad), /OLLAMA_PORT/);
});

test('the predictor sends one ticket, the fixed settings and no answer key to the local chat endpoint', async () => {
  const predict = makeOllamaPredictor({ port: 11434, fetchImpl: async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(init.redirect, 'error');
    const body = JSON.parse(init.body);
    assert.equal(body.model, DEFAULT_MODEL);
    assert.equal(body.stream, false);
    assert.deepEqual(body.options, options);
    assert.deepEqual(body.messages, [{ role: 'user', content: buildPrompt('Printer page is blank', 'revised') }]);
    return reply('technical_issue');
  } });
  assert.deepEqual(await predict('Printer page is blank', 'revised'), { raw: 'technical_issue', stop: 'stop', promptTokens: null, generatedTokens: null, totalMs: 2000 });
});

test('a missing duration is recorded as null, not NaN', async () => {
  const predict = makeOllamaPredictor({ port: 11434, fetchImpl: async () => reply('billing', { total_duration: undefined }) });
  assert.equal((await predict('x', 'baseline')).totalMs, null);
});

test('HTTP errors, another model and unfinished replies are rejected', async () => {
  const cases = [
    [new Response('no', { status: 500 }), /HTTP 500/],
    [reply('billing', { model: 'other:7b' }), /Unexpected Ollama reply/],
    [reply('billing', { done: false }), /Unexpected Ollama reply/],
  ];
  for (const [response, error] of cases) {
    await assert.rejects(makeOllamaPredictor({ port: 11434, fetchImpl: async () => response })('x', 'baseline'), error);
  }
});

test('the run stops early with a clear message when the model is not downloaded', async () => {
  const fetchImpl = async (url, init) => { assert.equal(url, 'http://127.0.0.1:11434/api/tags'); assert.equal(init.redirect, 'error'); return json({ models: [{ name: 'llama3.2:1b' }] }); };
  await assert.rejects(assertModelAvailable({ port: 11434, fetchImpl }), /ollama pull qwen2\.5:1\.5b/);
  const ok = await assertModelAvailable({ port: 11434, fetchImpl: async () => json({ models: [{ name: DEFAULT_MODEL, digest: '65ec06548149abcdef' }] }) });
  assert.deepEqual(ok, { model: DEFAULT_MODEL, digest: '65ec06548149' });
  await assert.rejects(assertModelAvailable({ port: 11434, fetchImpl: async () => { throw new Error('ECONNREFUSED'); } }), /ollama serve/);
});

const key = { a: 'billing', b: 'technical_issue' };
const row = (id, variant, raw, extra = {}) => ({ id, variant, raw, stop: 'stop', ...extra });

test('scoring counts truncated replies and local errors as misses without shrinking the total', () => {
  const report = scoreRun(key, [
    row('a', 'baseline', 'billing'), row('b', 'baseline', 'technical_issue', { stop: 'length' }),
    row('a', 'revised', 'billing'), { id: 'b', variant: 'revised', error: 'timeout' },
  ]);
  assert.deepEqual([report.baseline.correct, report.baseline.total, report.baseline.invalid], [1, 2, 1]);
  assert.deepEqual([report.revised.correct, report.revised.total, report.revised.callErrors], [1, 2, 1]);
});

test('scoring rejects incomplete, duplicate and unknown predictions', () => {
  assert.throws(() => scoreRun(key, [row('a', 'baseline', 'billing')]), /Incomplete run/);
  assert.throws(() => scoreRun(key, [row('a', 'baseline', 'billing'), row('a', 'baseline', 'billing'), row('a', 'revised', 'billing'), row('b', 'revised', 'billing')]), /duplicate/);
  assert.throws(() => scoreRun(key, [row('a', 'baseline', 'billing'), row('z', 'baseline', 'billing'), row('a', 'revised', 'billing'), row('b', 'revised', 'billing')]), /Unexpected/);
});

test('the archived predictions still reproduce results.json', async () => {
  const predictions = (await read('predictions.jsonl')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(scoreRun(JSON.parse(await read('key.json')), predictions), JSON.parse(await read('results.json')));
});
