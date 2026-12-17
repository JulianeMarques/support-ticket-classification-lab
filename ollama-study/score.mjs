import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { LABELS, VARIANTS, parseLabel } from '../lab.mjs';

export function scoreRun(key, predictions, variants = ['baseline', 'revised']) {
  if (!key || typeof key !== 'object' || Array.isArray(key)) throw new Error('Invalid answer key');
  const ids = Object.keys(key);
  if (!ids.length || ids.some(id => !LABELS.includes(key[id]))) throw new Error('Invalid answer key');
  if (!Array.isArray(variants) || !variants.length || new Set(variants).size !== variants.length || variants.some(v => !VARIANTS.includes(v))) throw new Error(`Expected unique prompt variants from: ${VARIANTS.join(', ')}`);
  const results = Object.fromEntries(variants.map(v => [v, Object.create(null)]));
  if (!Array.isArray(predictions) || predictions.length !== ids.length * variants.length) throw new Error('Incomplete run');
  const models = new Set(predictions.map(row => row?.model));
  if (models.size > 1 || [...models].some(model => model !== undefined && (typeof model !== 'string' || !model.trim()))) throw new Error('Expected one model per prediction file');
  for (const row of predictions) {
    if (!row || typeof row !== 'object') throw new Error('Unexpected prediction');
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
  const [a, b] = variants;
  if (variants.length === 2) {
    report.paired = { fixed: ids.filter(id => !results[a][id].correct && results[b][id].correct), regressed: ids.filter(id => results[a][id].correct && !results[b][id].correct) };
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: args } = parseArgs({ options: {
    key: { type: 'string' },
    predictions: { type: 'string' },
    variants: { type: 'string', default: 'baseline,revised' },
  } });
  const key = JSON.parse(await readFile(args.key ?? new URL('./key.json', import.meta.url), 'utf8'));
  const predictions = (await readFile(args.predictions ?? new URL('./predictions.jsonl', import.meta.url), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  console.log(JSON.stringify(scoreRun(key, predictions, args.variants.split(',').map(v => v.trim())), null, 2));
}
