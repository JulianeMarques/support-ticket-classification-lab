import { readFile, appendFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { VARIANTS } from '../lab.mjs';
import { DEFAULT_MODEL, assertModelAvailable, makeOllamaPredictor } from './ollama.mjs';

const { values: args } = parseArgs({ options: {
  tickets: { type: 'string' },
  out: { type: 'string' },
  variants: { type: 'string', default: 'baseline,revised' },
} });
const variants = args.variants.split(',').map(v => v.trim());
if (variants.some(v => !VARIANTS.includes(v)) || new Set(variants).size !== variants.length) throw new Error(`--variants must use unique names from: ${VARIANTS.join(', ')}`);

const tickets = JSON.parse(await readFile(args.tickets ?? new URL('./tickets.json', import.meta.url), 'utf8'));
const ids = new Set();
if (!Array.isArray(tickets) || !tickets.length || tickets.some(row => {
  if (typeof row?.id !== 'string' || !row.id.trim() || ids.has(row.id) || typeof row.text !== 'string' || !row.text.trim()) return true;
  ids.add(row.id);
  return false;
})) throw new Error('Expected a nonempty ticket array with unique IDs and nonempty texts');
const out = args.out ?? new URL('./predictions.jsonl', import.meta.url);

const model = process.env.OLLAMA_MODEL ?? DEFAULT_MODEL;
const { digest } = await assertModelAvailable({ model });
console.log(`Using ${model}${digest ? ` (${digest})` : ''}; variants: ${variants.join(', ')}`);

const predict = makeOllamaPredictor({ model });
await appendFile(out, '', { flag: 'wx' });
for (const [i, { id, text }] of tickets.entries()) {
  const order = variants.map((_, k) => variants[(k + i) % variants.length]);
  for (const variant of order) {
    let result;
    try { result = await predict(text, variant); }
    catch (e) { result = { error: e.message }; }
    await appendFile(out, `${JSON.stringify({ id, variant, model, ...result })}\n`);
  }
  if ((i + 1) % 4 === 0) console.log(`${i + 1}/${tickets.length} tickets recorded`);
}
