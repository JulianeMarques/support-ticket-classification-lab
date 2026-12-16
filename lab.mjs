import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const LABELS = Object.freeze(['account_access', 'billing', 'technical_issue']);
export const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const instruction = 'Classify the support ticket below. Reply with exactly one label: account_access, billing, or technical_issue. Do not explain your answer.';
const accessRule = 'Use account_access when the main problem is signing in, recovering an account, or completing account verification, even if it sounds like a technical failure.';

const labelGuide = [
  'Label meanings:',
  '- account_access: the person cannot sign in, recover an account, or complete account verification.',
  '- billing: charges, invoices, refunds, plan prices, seats, or payment methods.',
  '- technical_issue: the person can use the product, but a feature crashes, shows wrong data, loses settings, or does not display or behave as expected.',
].join('\n');

export const VARIANTS = Object.freeze(['baseline', 'revised', 'described']);

export function buildPrompt(text, variant) {
  if (!VARIANTS.includes(variant)) throw new Error('Unknown prompt variant');
  const extra = { baseline: [], revised: [accessRule], described: [accessRule, labelGuide] }[variant];
  return [instruction, ...extra, `Ticket: ${text}`].join('\n\n');
}

export function validateTickets(input) {
  if (!Array.isArray(input) || input.length === 0) throw new Error('Expected a nonempty ticket array');
  const seen = new Set();
  return input.map((row, index) => {
    if (typeof row?.text !== 'string' || !row.text.trim() || !LABELS.includes(row.expected_category)) {
      throw new Error(`Invalid ticket at position ${index + 1}`);
    }
    const text = row.text.trim();
    if (seen.has(text)) throw new Error(`Duplicate ticket at position ${index + 1}`);
    seen.add(text);
    return { text, expected_category: row.expected_category };
  });
}

export function parseLabel(value) {
  const label = typeof value === 'string' ? value.trim() : null;
  return LABELS.includes(label) ? label : null;
}

export async function evaluate(tickets, predict) {
  const results = [];
  for (const { text, expected_category } of validateTickets(tickets)) {
    const actual = parseLabel(await predict(text));
    results.push({ expected: expected_category, actual, correct: actual === expected_category });
  }
  return { correct: results.filter(row => row.correct).length, total: results.length, results };
}

export function makeClaudePredictor({ apiKey, model, variant, fetchImpl = fetch }) {
  if (!apiKey?.trim() || !model?.trim()) throw new Error('Set ANTHROPIC_API_KEY and ANTHROPIC_MODEL');
  return async text => {
    const response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 128, messages: [{ role: 'user', content: buildPrompt(text, variant) }] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Claude API request failed (HTTP ${response.status})`);
    const body = await response.json();
    if (!Array.isArray(body?.content)) throw new Error('Unexpected Claude API response');
    if (body.stop_reason === 'max_tokens') return null;
    return body.content.filter(block => block?.type === 'text').map(block => block.text).join('\n');
  };
}

async function main(args) {
  const [mode, ...options] = args;
  if (!mode || mode === '--help') {
    console.log(`Usage: node lab.mjs offline | live <${VARIANTS.join('|')}> [tickets-file]`);
    return;
  }
  if (mode === 'offline' && options.length === 0) {
    const tickets = JSON.parse(await readFile(new URL('./tickets.json', import.meta.url), 'utf8'));
    const demoLabels = ['technical_issue', 'account_access', 'billing', 'billing', 'technical_issue', 'technical_issue'];
    let cursor = 0;
    console.log(JSON.stringify({ mode: 'offline demo, fixed sample predictions; no API calls', ...(await evaluate(tickets, () => demoLabels[cursor++])) }, null, 2));
    return;
  }
  if (mode === 'live' && VARIANTS.includes(options[0]) && options.length <= 2) {
    const [variant, path] = options;
    const tickets = JSON.parse(await readFile(path ?? new URL('./tickets.json', import.meta.url), 'utf8'));
    const predict = makeClaudePredictor({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL, variant });
    console.log(JSON.stringify({ mode, variant, model: process.env.ANTHROPIC_MODEL, ...(await evaluate(tickets, predict)) }, null, 2));
    return;
  }
  throw new Error('Invalid arguments. Run node lab.mjs --help');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
