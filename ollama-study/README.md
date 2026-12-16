# Local model comparison (December 16, 2026)

Both prompts were run on the same 24 new fictional support tickets with Ollama 0.40.22 and Qwen2.5 1.5B Instruct (Q4_K_M, model ID `65ec06548149`). The run used CPU only and made 48 loopback requests, with no cloud inference, API key, or paid calls.

| Prompt | Overall | Account access | Billing | Technical issue |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 17/24 | 8/8 | 8/8 | 1/8 |
| Revised | 19/24 | 8/8 | 8/8 | 3/8 |

The revised prompt corrected two tickets and regressed on none. Both corrections were technical issues. Five technical issues were still routed to account access by both prompts. One ticket mentioned a successful sign-in, but the other four did not mention login or passwords. The errors point to a broader tendency to predict account access for technical issues on this set. The small model may have contributed, but a single run cannot tell whether a larger model would do better. All 48 replies contained a valid label. This is one run on one small synthetic set, not evidence of a general improvement or a result from the Claude API. It is separate from the scripted offline demo.

## Reproduce locally

Use Node.js 22 and Ollama. At the repository root, keep the prompt definitions in `lab.mjs` unchanged. If Ollama is not already running locally, start it in a terminal:

```sh
ollama serve
```

In another terminal, load the public model if it is not cached: `ollama pull qwen2.5:1.5b`. This step downloads model files; the inference requests stay local. Check `ollama list` for ID `65ec06548149` because tags can change. To preserve the archived records, run in a fresh copy and move `ollama-study/predictions.jsonl` out of that copy before running `node ollama-study/run.mjs`. Then run `node ollama-study/score.mjs`. The runner refuses to overwrite an existing predictions file. It connects only to `127.0.0.1`, using Ollama's default port `11434`. For a custom local server port, set `OLLAMA_PORT` for the runner and start Ollama with the matching port, for example `OLLAMA_HOST=127.0.0.1:11439 ollama serve` and `OLLAMA_PORT=11439 node ollama-study/run.mjs`. For model downloads on that custom port, set the same `OLLAMA_HOST` for `ollama pull`. The original measurement used that custom port; the port does not affect model settings.

I fixed the synthetic tickets, labels and prompts before the run. Each request had only one ticket, no history and no answer key. Prompt order alternated per ticket. Both variants used the same settings: temperature 0, seed 42, 512-token context, 32-token generation limit and one CPU thread. I count a trimmed exact label as correct, flag truncated replies as invalid, and report local errors separately without removing those tickets from the denominator. See `results.json` and `predictions.jsonl` for the measured run.
