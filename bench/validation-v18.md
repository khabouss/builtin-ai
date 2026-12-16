# local-ai v0.18.0 — validation

## Milestone: opt-in native arithmetic expression-constrained decoding

Restored the highest-semver Library release v0.17.0, SHA-256 f314fc0bfc91bb5d3b4885df5de0b58d990cf43e558cc324231dec42017fd859. Fresh dependency install; baseline 82/82 tests. The new explicit `createCalculatorTool({constrained:true})` attaches a native GBNF grammar to the tool. Default `createCalculatorTool()` is unchanged (including system prompt and JSON schema). No model overrides, automatic routing, model manifests, dependency pins, privacy controls or deterministic arithmetic parser relaxed or changed.

- Grammar describes one JSON object with an expression string composed of decimal numbers, binary + - * /, unary +/-, balanced parentheses and ASCII spaces. No equals signs, braces inside the expression, currency, percent, executable text or arbitrary identifiers. Grammar decoding restricts tokens but does not prove completion or semantic correctness.
- Optional `Tool.grammar` and `GenerateOptions.grammar` are trusted caller-controlled GBNF strings; the native llama.cpp backend uses it instead of its generated JSON schema grammar. If a tool specifies a grammar, it takes precedence over the per-call option. The existing schema remains present (including routing to extraction) and Ajv post-generation validation remains mandatory for extract/call. Custom backends can ignore grammar, so the bounded parser remains authoritative and invalid arguments still fail closed. No automatic retry or output repair.
- SDK validates grammar string nonempty, at most 16,384 characters; this limit does not guarantee bounds on native grammar complexity. Never derive grammar from untrusted prompt text. The calculator itself continues to enforce all its resource and syntax limits; the decoder grammar does not enforce all parser bounds or nonzero denominators.
- 85/85 final regression tests: three new tests cover opt-in/default compatibility, schema and parser rejection under a custom backend, explicit path routing, cancellation before inference, grammar length validation and disjoint frozen benchmark selection. Existing 300 independent arithmetic fixtures were retested by the regression suite.

## Independent paired public evaluation

Public GSM8K official test split, same verified upstream commit 3101c7d5072418e28b9008a6636bde82a006892c and pinned SHA-256 3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14 (1,319 rows, 749,738 bytes). Rank SHA-256 of `local-ai-gsm8k-constrained-v1:<zero-based index>` ascending, excluding the 40 unique rows from v0.15 and v0.17, take 20 and sort by index. No selection based on problem text, answer or model outputs. Frozen sample before inference: 47, 157, 200, 209, 268, 283, 415, 444, 478, 523, 663, 698, 710, 862, 982, 1017, 1199, 1217, 1236, 1287. Manifest includes SHA-256 of each reference row and prompt, exact numeric references, grammar, tool description/schema and settings. Raw questions are not bundled. Disjoint from our previous samples, not evidence against training contamination.

Four separate sequential native CPU worker processes using the verified Qwen2.5 0.5B and 1.5B Q4_K_M GGUFs. Identical tool description, user question, JSON schema, maxTokens=64, temperature=0, context=2048 for legacy and constrained; one warmup per worker. Only the decoding grammar changes. Offline=true, GPU=false, JS transport guard (not OS network sandbox). Each question attempted once, no retry or post-hoc tuning, no reference labels/model hints. Strict rational value scoring, using the existing independent numeric normalizer. Parser or JSON/schema failures counted as invalid/errors. Accepted but semantically incorrect expressions count as wrong numeric. Truncation overlaps other counts. Latency includes SDK overhead; peak RSS is whole worker process. Single Linux run, small English sample, not full benchmark score or cross-platform claim.

### Observed results

| Model | Mode | Correct | Invalid | Wrong numeric | Errors | Truncated | Mean ms | Peak RSS bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | legacy | 3/20 | 14 | 3 | 14 | 2 | 1098.44 | 1045585920 |
| Qwen2.5 0.5B | constrained | 3/20 | 0 | 17 | 0 | 0 | 1010.25 | 1012027392 |
| Qwen2.5 1.5B | legacy | 2/20 | 1 | 17 | 1 | 1 | 1887.30 | 2134409216 |
| Qwen2.5 1.5B | constrained | 2/20 | 0 | 18 | 0 | 0 | 1438.96 | 2161897472 |

Paired small: both correct 3, legacy-only 0, constrained-only 0, neither 17. Paired medium: both correct 2, legacy-only 0, constrained-only 0, neither 18. The observed set of solved questions is identical within each model, not just the aggregate score. Legacy small had 13 parser rejections and one invalid JSON; medium had one invalid JSON. Both constrained modes completed all 20 with parseable, bounded expressions and no observed truncation. Descriptively mean latency dropped ~8.0% and ~23.8%, but single-run evidence lacks repeated timing controls. RSS was lower on small and slightly higher on medium. No statistically established speed, accuracy or memory improvement is claimed.

The grammar eliminated the observed format failures; it did not improve semantic reasoning on this independent holdout. It converted invalid results into valid but incorrect numbers. This is a format reliability improvement only when callers can verify the meaning of the expression, not a reason to trust the numeric answer automatically. No default tool or model routing promotion. Future work should diversify independent language/task coverage and evaluate candidate model quality and CPU resources rather than repeatedly tune arithmetic on this sample.

- Node verifier checked all 80 records including model identities/hashes, exact calculator results, JSON/JSONL consistency and paired scores.
- Independent Python oracle re-hashed the public source, independently selected rows, checked reference and prompt hashes, and evaluated all 65 accepted expressions with Python Fraction and a restricted AST (no eval). All 80 scores and paired counts matched. Reports and failing expressions/errors in bench/gsm8k-constrained-v18/. Invalid pre-schema response text is not retained by BuiltinAI.call; failures are retained with metadata.
- Linux glibc x64, Node v24.24.0, npm 11.21.3, AMD EPYC 9V74, 9 logical CPUs visible, total memory 10,451,402,752 bytes. No fresh macOS/Windows/ARM, GPU, OS network namespace, broader tasks or full benchmark coverage. Prior validation and negative outcomes retained, no npm publication or account access.

### Reproduction

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm test
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:constrained:prepare
BUILTIN_AI_GSM8K_CONSTRAINED_OUTPUT="$PWD/bench/gsm8k-constrained-reproduction" npm run bench:gsm8k:constrained
node scripts/verify-gsm8k-constrained-report.mjs bench/gsm8k-constrained-reproduction
python scripts/verify-gsm8k-constrained-oracle.py bench/gsm8k-constrained-reproduction
```

Choose a fresh run directory. Preparation downloads public files; inference itself is local.

### Fresh package consumers

All three independent v0.18.0 Linux glibc x64 CPU-mode consumer installs completed. TypeScript declarations passed. Full/text each executed the native legacy AND constrained calculator tool for 27*13 and obtained 351, as well as Paris generation, measured small route and constrained extraction count=3. Full/tasks normalized 384-dimensional embeddings and persisted retrieval returned bank. All editions verified pure calculator 3/10, unsafe-text rejection and CLI -10 in an empty cache remaining empty. Installed bytes: full 575,622,555; text 88,164,741; tasks 489,818,659, excluding model weights and symlinks. No footprint reduction claim. Standard install and optional QA/vision not repeated. Artifacts verified version, content and all compiled dist files byte-for-byte; no node_modules or weights bundled. See bench/validation-v18-cpu.log, bench/package-install-cpu-results.json and bench/validation-v18-artifacts.log. A transient execution transport disconnect occurred after inference and during release note writing; recovered workspace, completed notes and confirmed package result file and logs. No model run was repeated.
