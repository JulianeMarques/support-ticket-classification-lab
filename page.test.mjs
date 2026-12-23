import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPrompt } from './lab.mjs';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const json = async path => JSON.parse(await read(path));
const page = await read('./index.html');

test('the page shows the same prompt text the lab sends', () => {
  const lines = buildPrompt('', 'described').split('\n').map(line => line.replace(/^- /, '').trim());
  for (const line of lines.filter(line => line && line !== 'Label meanings:' && line !== 'Ticket:')) assert.ok(page.includes(line), line);
});

test('the figures written in the page match the saved reports', async () => {
  const first = await json('./ollama-study/results.json');
  const rerun = await json('./ollama-study/v2/results-old-1.5b.json');
  const second = await json('./ollama-study/v2/results-holdout-1.5b.json');
  const wrong = [first.baseline, first.revised, second.baseline, second.revised, second.described].flatMap(r => r.misses);
  assert.equal(wrong.length, 27);
  assert.equal(wrong.filter(m => m.actual === 'account_access').length, 26);
  assert.equal(second.revised.correct - second.described.correct, 2);
  assert.deepEqual([rerun.baseline.correct, rerun.revised.correct], [17, 19]);
  const ids = report => report.revised.misses.map(m => m.id);
  assert.deepEqual(ids(first).filter(id => !ids(rerun).includes(id)), ['e10']);
  assert.deepEqual(ids(rerun).filter(id => !ids(first).includes(id)), ['e17']);
});
