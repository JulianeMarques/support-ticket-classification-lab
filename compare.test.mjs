import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPrompt } from './lab.mjs';
import { loadHoldout, compareVariants, makeScriptedPredictor } from './compare.mjs';

const read = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
const [tickets, key, original, responses] = await Promise.all(['holdout-tickets.json','holdout-answer-key.json','tickets.json','holdout-predictions.json'].map(read));

test('the 12 holdout inputs contain only ids and novel texts, balanced against the separate key', () => {
  assert.equal(tickets.length, 12);
  assert.equal(new Set(tickets.map(t => t.id)).size, 12);
  assert.equal(new Set(tickets.map(t => t.text)).size, 12);
  for (const row of tickets) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'text']);
    assert.ok(!original.some(t => t.text.trim() === row.text.trim()));
  }
  const counts = new Map();
  for (const { expected } of loadHoldout(tickets, key)) counts.set(expected, (counts.get(expected) ?? 0) + 1);
  assert.deepEqual([...counts.entries()].sort(), [['account_access',4],['billing',4],['technical_issue',4]]);
});

test('missing answer and prediction ids fail rather than shrink the denominator', async () => {
  const missing = { ...key };
  delete missing.h12;
  assert.throws(() => loadHoldout(tickets, missing), /missing h12/);
  const unmatched = structuredClone(responses);
  delete unmatched.variants.baseline.h12;
  await assert.rejects(compareVariants(loadHoldout(tickets, key), unmatched), /missing h12/);
});

test('scores and reports independent misses for each scripted variant', async () => {
  const report = await compareVariants(loadHoldout(tickets, key), responses);
  assert.deepEqual([report.baseline.correct, report.baseline.total, report.revised.correct, report.revised.total], [10,12,11,12]);
  assert.deepEqual(report.baseline.misses.map(r => r.id), ['h01', 'h03']);
  assert.deepEqual(report.revised.misses.map(r => r.id), ['h07']);
});

test('extra words are invalid and count as a miss; whitespace alone is accepted around a label', async () => {
  const table = structuredClone(responses);
  table.variants.revised.h05 = 'billing please';
  table.variants.revised.h06 = '  billing\n';
  const { revised } = await compareVariants(loadHoldout(tickets, key), table);
  assert.equal(revised.correct, 10);
  assert.equal(revised.total, 12);
  assert.deepEqual(revised.invalid_outputs, ['h05']);
  assert.deepEqual(revised.misses[0], { id: 'h05', expected: 'billing', actual: null });
});

test('the scripted predictor input is the built prompt from ticket text, not a ticket with the key', async () => {
  const { text, expected } = loadHoldout(tickets, key)[0];
  const prompt = buildPrompt(text, 'baseline');
  const predict = makeScriptedPredictor(new Map([[prompt, 'billing']]));
  assert.equal(await predict(prompt), 'billing');
  await assert.rejects(predict(`${prompt}\nAnswer: ${expected}`), /No scripted prediction/);
});
