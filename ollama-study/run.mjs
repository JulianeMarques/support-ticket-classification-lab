import { readFile, appendFile } from 'node:fs/promises';
import { makeOllamaPredictor } from './ollama.mjs';

const tickets = JSON.parse(await readFile(new URL('./tickets.json', import.meta.url), 'utf8'));
const log = new URL('./predictions.jsonl', import.meta.url);
const predict = makeOllamaPredictor();
await appendFile(log, '', { flag: 'wx' });
for (const [i, { id, text }] of tickets.entries()) {
  const order = i % 2 ? ['revised', 'baseline'] : ['baseline', 'revised'];
  for (const variant of order) {
    let result;
    try { result = await predict(text, variant); }
    catch (e) { result = { error: e.message }; }
    await appendFile(log, `${JSON.stringify({ id, variant, ...result })}\n`);
  }
  if ((i + 1) % 4 === 0) console.log(`${i + 1}/${tickets.length} pairs recorded`);
}
