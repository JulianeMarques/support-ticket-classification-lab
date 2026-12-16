import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildPrompt, parseLabel, LABELS } from './lab.mjs';

export function loadHoldout(ticketsInput, keyInput) {
  if (!Array.isArray(ticketsInput) || ticketsInput.length === 0) throw new Error('Expected a nonempty holdout ticket array');
  if (typeof keyInput !== 'object' || keyInput === null || Array.isArray(keyInput)) throw new Error('Expected an answer-key object');
  const seenIds = new Set();
  const seenTexts = new Set();
  const tickets = ticketsInput.map((row, index) => {
    if (typeof row?.id !== 'string' || !row.id.trim()) throw new Error(`Invalid ticket id at position ${index + 1}`);
    if (typeof row?.text !== 'string' || !row.text.trim()) throw new Error(`Invalid ticket text at position ${index + 1}`);
    const id = row.id.trim();
    const text = row.text.trim();
    if (seenIds.has(id)) throw new Error(`Duplicate ticket id ${id}`);
    if (seenTexts.has(text)) throw new Error(`Duplicate ticket text at position ${index + 1}`);
    seenIds.add(id);
    seenTexts.add(text);
    return { id, text };
  });
  for (const [id, label] of Object.entries(keyInput)) {
    if (!seenIds.has(id)) throw new Error(`Answer key has unknown id ${id}`);
    if (!LABELS.includes(label)) throw new Error(`Answer key has invalid label for ${id}`);
  }
  for (const { id } of tickets) {
    if (!(id in keyInput)) throw new Error(`Answer key is missing ${id}`);
  }
  return tickets.map(({ id, text }) => ({ id, text, expected: keyInput[id] }));
}

export function makeScriptedPredictor(responsesByPrompt) {
  return async prompt => {
    if (!responsesByPrompt.has(prompt)) throw new Error('No scripted prediction for this prompt');
    return responsesByPrompt.get(prompt);
  };
}

export async function compareVariants(holdout, predictions, variants = ['baseline', 'revised']) {
  const report = {};
  for (const variant of variants) {
    const table = predictions?.variants?.[variant];
    if (typeof table !== 'object' || table === null) throw new Error(`Missing predictions for variant ${variant}`);
    for (const id of Object.keys(table)) {
      if (!holdout.some(row => row.id === id)) throw new Error(`Predictions for ${variant} have unknown id ${id}`);
    }
    const responsesByPrompt = new Map();
    for (const { id, text } of holdout) {
      if (!(id in table)) throw new Error(`Predictions for ${variant} are missing ${id}`);
      responsesByPrompt.set(buildPrompt(text, variant), table[id]);
    }
    const predict = makeScriptedPredictor(responsesByPrompt);
    const results = [];
    for (const { id, text, expected } of holdout) {
      const actual = parseLabel(await predict(buildPrompt(text, variant)));
      results.push({ id, expected, actual, correct: actual === expected });
    }
    report[variant] = {
      correct: results.filter(row => row.correct).length,
      total: results.length,
      invalid_outputs: results.filter(row => row.actual === null).map(row => row.id),
      misses: results.filter(row => !row.correct).map(row => ({ id: row.id, expected: row.expected, actual: row.actual })),
    };
  }
  return report;
}

async function main(args) {
  if (args.includes('--help')) {
    console.log('Usage: node compare.mjs [tickets-file] [answer-key-file] [predictions-file]');
    return;
  }
  const [ticketsPath, keyPath, predictionsPath] = args;
  const base = import.meta.url;
  const tickets = JSON.parse(await readFile(new URL(ticketsPath ?? './holdout-tickets.json', base), 'utf8'));
  const key = JSON.parse(await readFile(new URL(keyPath ?? './holdout-answer-key.json', base), 'utf8'));
  const predictions = JSON.parse(await readFile(new URL(predictionsPath ?? './holdout-predictions.json', base), 'utf8'));
  const holdout = loadHoldout(tickets, key);
  const report = await compareVariants(holdout, predictions);
  console.log(JSON.stringify({ mode: 'offline comparison, scripted predictions; not model results', ...report }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
