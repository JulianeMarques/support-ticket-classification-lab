# Support Ticket Classification Lab

This small Node.js lab suggests a queue for a fictional support ticket: `account_access`, `billing`, or `technical_issue`. It does not resolve tickets, reply to customers, or route anything in a real system.

## Run locally without an API key

Use Node.js 22 or later. There are no dependencies to install.

```sh
node --test
node lab.mjs offline
```

The offline command scores fixed sample predictions and deliberately includes a miss. Its 5/6 is a demonstration of the scoring code, not a model result. The test suite checks the prompts, fixture validation, strict label parsing, scoring and Claude adapter with a mocked request. No network access is needed.

## What we measured manually

| Prompt | Correct on the original six tickets |
| --- | ---: |
| Baseline: request one label | 5/6 |
| Revised: clarify the account-access rule | 6/6 |

These are manual Claude chat results on `tickets.json`. In the first round the password-reset case was classified as a technical issue. The revised prompt says that signing in, account recovery, and account verification belong to `account_access`, even when they sound like technical failures. It corrected that case in the manual retest. Since both rounds used the same six examples and one of those examples informed the revision, this is not evidence that it will improve on unseen tickets.

## Compare the prompts with the Claude API

The CLI reads `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` from your environment. Set them outside the repository, using a model available to your account. Never put a real key in this repository. Live calls may incur API charges. The lab makes one request per ticket, per run, to the [Claude Messages API](https://platform.claude.com/docs/en/api/messages/create). Use synthetic tickets only. Do not send customer or company data.

```sh
node lab.mjs live baseline
node lab.mjs live revised
```

For a fairer check, prepare a separate, previously unused JSON file with the same fields as `tickets.json`. Decide each expected label before running either prompt. Run both prompts on that file with the same model and compare the misses as well as the totals:

```sh
node lab.mjs live baseline holdout.json
node lab.mjs live revised holdout.json
```

Only the ticket text goes into the prompt; the expected label stays local. Any output other than exactly one permitted label, after trimming whitespace, is counted as a miss. This lab does not claim production accuracy. A live API run has not been performed as part of the initial implementation.

The original examples were reviewed and manually tested by Juliane. The Node.js implementation, tests, and documentation were prepared with AI assistance.
