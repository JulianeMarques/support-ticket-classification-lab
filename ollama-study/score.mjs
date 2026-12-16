import { readFile } from 'node:fs/promises';
import { LABELS, parseLabel } from '../lab.mjs';
const read = async n => readFile(new URL(n, import.meta.url), 'utf8');
const key = JSON.parse(await read('key.json'));
const ids = Object.keys(key);
const predictions = (await read('predictions.jsonl')).trim().split('\n').map(JSON.parse);
const variants = ['baseline', 'revised'];
const results = Object.fromEntries(variants.map(v => [v, {}]));
if (predictions.length !== ids.length * variants.length) throw new Error('Incomplete run');
for (const row of predictions) {
  const { id, variant } = row;
  if (!ids.includes(id) || !variants.includes(variant) || Object.hasOwn(results[variant], id)) throw new Error('Unexpected or duplicate prediction');
  const actual = row.error || row.stop === 'length' ? null : parseLabel(row.raw);
  results[variant][id] = { expected: key[id], actual, correct: actual === key[id], failure: row.error ? 'local_call_error' : actual === null ? 'invalid' : null, raw: row.raw, stop: row.stop };
}
const report = {};
for (const variant of variants) {
  const rows = Object.values(results[variant]);
  report[variant] = {
    correct: rows.filter(r => r.correct).length,
    total: rows.length,
    byClass: Object.fromEntries(LABELS.map(label => [label, rows.filter(r => r.expected === label && r.correct).length])),
    invalid: rows.filter(r => r.failure === 'invalid').length,
    callErrors: rows.filter(r => r.failure === 'local_call_error').length,
    misses: Object.entries(results[variant]).filter(([, r]) => !r.correct).map(([id, r]) => ({ id, ...r })),
  };
}
report.paired = { fixed: ids.filter(id => !results.baseline[id].correct && results.revised[id].correct), regressed: ids.filter(id => results.baseline[id].correct && !results.revised[id].correct) };
console.log(JSON.stringify(report, null, 2));
