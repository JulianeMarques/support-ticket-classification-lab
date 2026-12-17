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

In another terminal, load the public model if it is not cached: `ollama pull qwen2.5:1.5b`. This step downloads model files; the inference requests stay local. Check `ollama list` for ID `65ec06548149` because tags can change. To preserve the archived records, write fresh output with `node ollama-study/run.mjs --out /tmp/ollama-original-rerun.jsonl` and score it with `node ollama-study/score.mjs --predictions /tmp/ollama-original-rerun.jsonl`. Substitute a fresh local path for `/tmp/ollama-original-rerun.jsonl` on your system. With no options, the scorer still reads the original archive. The runner refuses to overwrite an existing predictions file. It connects only to `127.0.0.1`, using Ollama's default port `11434`. For a custom local server port, set `OLLAMA_PORT` for the runner and start Ollama with the matching port, for example `OLLAMA_HOST=127.0.0.1:11439 ollama serve` and `OLLAMA_PORT=11439 node ollama-study/run.mjs`. For model downloads on that custom port, set the same `OLLAMA_HOST` for `ollama pull`. The original measurement used that custom port; the port does not affect model settings.

I fixed the synthetic tickets, labels and prompts before the run. Each request had only one ticket, no history and no answer key. Prompt order alternated per ticket. Both variants used the same settings: temperature 0, seed 42, 512-token context, 32-token generation limit and one CPU thread. I count a trimmed exact label as correct, flag truncated replies as invalid, and report local errors separately without removing those tickets from the denominator. See `results.json` and `predictions.jsonl` for the measured run.

## Follow-up: three prompts (December 16, 2026)

`described` is the revised prompt plus definitions of the three ticket categories. It was written after reviewing the original run, so the new run on the original 24 tickets is exploratory. The separate holdout contains 24 new fictional English tickets, eight per category. It was written and labeled by a reviewer who did not see the original tickets, prior results or prompt changes. The tickets and separate answer key were frozen before inference. Only one ticket and one prompt were sent per request. The scorer, not the model, read the key.

Both follow-up runs used Ollama 0.40.22 and Qwen2.5 1.5B Instruct (Q4_K_M, ID `65ec06548149`) on CPU, at the original inference settings. The first prompt rotated by ticket. The service bound to loopback with cloud features disabled. There were 72 local inference requests per set with no invalid replies, truncation or local request errors.

| Set | Prompt | Total | Account access | Billing | Technical issue |
| --- | --- | ---: | ---: | ---: | ---: |
| Original, exploratory rerun | Baseline | 17/24 | 8/8 | 8/8 | 1/8 |
| Original, exploratory rerun | Revised | 19/24 | 8/8 | 8/8 | 3/8 |
| Original, exploratory rerun | Described | 16/24 | 8/8 | 8/8 | 0/8 |
| New holdout | Baseline | 19/24 | 8/8 | 6/8 | 5/8 |
| New holdout | Revised | 20/24 | 8/8 | 8/8 | 4/8 |
| New holdout | Described | 18/24 | 8/8 | 8/8 | 2/8 |

On the new holdout, revised fixed two baseline billing misses and regressed on one technical ticket. Described fixed none of the revised misses and regressed on two technical tickets (`t19`, `t23`). It also fixed none of the revised misses on the original set and regressed on three technical tickets there. Account access stayed at 8/8 in all runs. These runs do not support using the described prompt as an improvement. A small synthetic set cannot establish performance in production.

The original rerun matched the archived baseline and revised totals but not all the same predictions. Baseline matched all 24 archived labels. For revised, `e10` changed from `account_access` to `technical_issue`, and `e17` changed the other way, so the total stayed the same. The original archive was not overwritten. The 3B model was not run: the 1.93 GB model file alone exceeded available memory before runtime overhead on the test machine, and there was no swap. There is no comparison between model sizes.

[Original-set follow-up predictions](v2/predictions-old-1.5b.jsonl) and [score report](v2/results-old-1.5b.json); [frozen holdout tickets](v2/tickets-v2.json), [separate answer key](v2/key-v2.json), [holdout predictions](v2/predictions-holdout-1.5b.jsonl) and [score report](v2/results-holdout-1.5b.json). [SHA-256 checksums](v2/SHA256SUMS.txt) identify the exact files.

### Reproduce the follow-up

On a machine with enough memory, download the model first and run Ollama on loopback with cloud features disabled. For example, start the server with `OLLAMA_NO_CLOUD=1 ollama serve` in a POSIX shell, run `ollama pull qwen2.5:1.5b` if the model is not cached, and verify model ID `65ec06548149` with `ollama list`. No API key is needed for local inference. Use new output paths for new runs. The examples use `/tmp`; substitute a fresh local path if needed.

```sh
# Exploratory rerun of the original set
OLLAMA_MODEL=qwen2.5:1.5b node ollama-study/run.mjs --variants baseline,revised,described --out /tmp/ollama-v2-original.jsonl
node ollama-study/score.mjs --variants baseline,revised,described --predictions /tmp/ollama-v2-original.jsonl

# New holdout: the runner takes tickets, not the separate key
OLLAMA_MODEL=qwen2.5:1.5b node ollama-study/run.mjs --tickets ollama-study/v2/tickets-v2.json --variants baseline,revised,described --out /tmp/ollama-v2-holdout.jsonl
node ollama-study/score.mjs --key ollama-study/v2/key-v2.json --variants baseline,revised,described --predictions /tmp/ollama-v2-holdout.jsonl
```

To rescore archived follow-up replies without Ollama, use the same scorer commands with `ollama-study/v2/predictions-old-1.5b.jsonl` or `ollama-study/v2/predictions-holdout-1.5b.jsonl` respectively.
