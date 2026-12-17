import { buildPrompt } from '../lab.mjs';

export const DEFAULT_MODEL = 'qwen2.5:1.5b';
export const options = Object.freeze({ temperature: 0, seed: 42, num_ctx: 512, num_thread: 1, num_predict: 32, num_gpu: 0 });

export function localBaseUrl(port = process.env.OLLAMA_PORT ?? 11434) {
  if (!/^\d{1,5}$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('OLLAMA_PORT must be a local port number between 1 and 65535');
  }
  return `http://127.0.0.1:${Number(port)}`;
}

export async function assertModelAvailable({ model = DEFAULT_MODEL, fetchImpl = fetch, port } = {}) {
  const endpoint = `${localBaseUrl(port)}/api/tags`;
  if (typeof model !== 'string' || !/^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/i.test(model) || /(?:^|[-_.:])cloud(?:$|[-_.:])/i.test(model)) {
    throw new Error('OLLAMA_MODEL must be a local model tag, such as qwen2.5:1.5b');
  }
  let response;
  try {
    response = await fetchImpl(endpoint, { redirect: 'error', signal: AbortSignal.timeout(5_000) });
  } catch {
    throw new Error('Could not reach Ollama on 127.0.0.1. Start it with: ollama serve');
  }
  if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status} when listing models`);
  const body = await response.json();
  const found = Array.isArray(body?.models) && body.models.find(m => m?.name === model || m?.model === model);
  if (found?.remote_model || found?.remote_host) throw new Error('Cloud-backed models are not allowed in this local study');
  if (!found) throw new Error(`Model ${model} is not downloaded. Run: ollama pull ${model}`);
  return { model, digest: typeof found.digest === 'string' ? found.digest.slice(0, 12) : null };
}

export function makeOllamaPredictor({ model = DEFAULT_MODEL, fetchImpl = fetch, port } = {}) {
  const endpoint = `${localBaseUrl(port)}/api/chat`;
  return async (text, variant) => {
    const response = await fetchImpl(endpoint, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({ model, stream: false, messages: [{ role: 'user', content: buildPrompt(text, variant) }], options }),
    });
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const reply = await response.json();
    if (reply.model !== model || reply.done !== true || typeof reply.message?.content !== 'string') throw new Error('Unexpected Ollama reply');
    return {
      raw: reply.message.content,
      stop: reply.done_reason ?? null,
      promptTokens: reply.prompt_eval_count ?? null,
      generatedTokens: reply.eval_count ?? null,
      totalMs: Number.isFinite(reply.total_duration) ? reply.total_duration / 1e6 : null,
    };
  };
}
