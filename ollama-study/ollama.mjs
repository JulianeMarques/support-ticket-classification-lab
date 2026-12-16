import { buildPrompt } from '../lab.mjs';

export const model = 'qwen2.5:1.5b';
export const options = Object.freeze({ temperature: 0, seed: 42, num_ctx: 512, num_thread: 1, num_predict: 32, num_gpu: 0 });
export function makeOllamaPredictor({ fetchImpl = fetch, port = process.env.OLLAMA_PORT ?? 11434 } = {}) {
  if (!/^\d{1,5}$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('OLLAMA_PORT must be a local port number between 1 and 65535');
  }
  const endpoint = `http://127.0.0.1:${Number(port)}/api/chat`;
  return async (text, variant) => {
    const response = await fetchImpl(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({ model, stream: false, messages: [{ role: 'user', content: buildPrompt(text, variant) }], options }),
    });
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const reply = await response.json();
    if (reply.model !== model || reply.done !== true || typeof reply.message?.content !== 'string') throw new Error('Unexpected Ollama reply');
    return { raw: reply.message.content, stop: reply.done_reason ?? null, promptTokens: reply.prompt_eval_count ?? null, generatedTokens: reply.eval_count ?? null, totalMs: reply.total_duration / 1e6 };
  };
}
