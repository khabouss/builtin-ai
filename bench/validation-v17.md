# local-ai v0.17.0 — validation

## Milestone: independent public word-problem calculator evaluation

Restored the highest-semver Library source release v0.16.0; archive SHA-256 a82467c26171fafa6f326f34a4e03f09edf649df56c7b8e7d8f2b35c2b3e4507. Fresh dependency install succeeded and baseline regression suite passed 78/78. No inference runtime changes, dependency changes, model overrides, automatic route policy, privacy changes or new runtime feature: this is a benchmark/verification milestone toward v1.0. The earlier synthetic diagnostic's improvement does NOT generalize to both models on this holdout.

### Protocol frozen before inference

- Public GSM8K official test split, upstream commit 3101c7d5072418e28b9008a6636bde82a006892c, 1,319 JSONL rows, 749,738 bytes. Whole-file SHA-256 3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14 verified.
- Sample: sort SHA-256 of UTF-8 `local-ai-gsm8k-calculator-v1:<zero-based row index>` ascending, excluding all 20 v0.15 rows, take first 20, then sort by row index. No selection by answer or problem text. Sample IDs: 116, 223, 412, 517, 547, 594, 643, 655, 669, 714, 731, 740, 799, 822, 954, 1082, 1189, 1197, 1290, 1312. Manifest contains row and prompt SHA-256s, reference values, system prompt, tool schema/description and settings. Raw source text not bundled. These rows are disjoint from our prior benchmark, not evidence of absence of training contamination.
- Two pinned Qwen2.5-Instruct Q4_K_M GGUFs (0.5B and 1.5B); both file hashes and size verified. Real local CPU, GPU false, offline true, JavaScript network guard per worker, context 2048, temperature 0, one warmup per worker. Four sequential isolated worker processes; same 20 question strings in each, reference labels never passed to the model. Direct mode instructs bare numeric answer, maxTokens 32; tool mode uses existing BuiltinAI.call and unchanged createCalculatorTool with maxTokens 64. No retries, post-hoc extraction, prompt tuning after seeing output, or automatic tool selection.
- Scoring accepts a bare signed integer/decimal (including correctly grouped commas) or signed integer fraction with nonzero denominator. Exact reduced rational comparison implemented independently of SDK calculate; no floating point. No units, prose, equations, approximate matching or partial-credit extraction. Tool mode compares exact calculator result. Tool argument/parser failures are counted as invalid/errors, including schema/JSON failures before handler. Successful-but-wrong expressions count as wrong numeric. Truncation is an overlapping count, not an additional category.
- Timings are per question including SDK overhead; peak RSS is whole worker process, not model-only RAM. Warmup and elapsed times retained separately. These are single-run Linux measurements, not universal CPU benchmarks. Differences in system prompt, constrained output and token budgets confound causal claims about tool use alone.

### Results: 80 real model executions

| Model | Mode | Correct | Invalid | Wrong numeric | Errors | Truncated | Mean ms | Peak RSS bytes |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | direct | 3/20 | 5 | 12 | 0 | 1 | 416.82 | 947167232 |
| Qwen2.5 0.5B | calculator | 2/20 | 11 | 7 | 11 | 1 | 874.32 | 1036681216 |
| Qwen2.5 1.5B | direct | 3/20 | 0 | 17 | 0 | 0 | 794.26 | 2078908416 |
| Qwen2.5 1.5B | calculator | 11/20 | 1 | 8 | 1 | 0 | 1616.38 | 2144071680 |

Paired outcomes: small both correct 0, direct-only 3, tool-only 2, neither 15. Medium both correct 2, direct-only 1, tool-only 9, neither 8. The tool cost approximately 2.10x and 2.04x mean latency, respectively. Small model's tool mode produced 10 parser rejections (e.g. trailing equations, stray braces, currency/percent tokens) and 1 invalid JSON result, with only 9 accepted expressions; 7 of the accepted expressions were semantically wrong. Medium tool mode had 1 parser rejection (currency symbol) and 8 accepted-but-wrong expressions. Valid arithmetic is not proof of valid reasoning; the model must correctly translate the question. The deterministic arithmetic engine is not the bottleneck in the 28 accepted tool expressions. The two model modes are not uniformly improved; no automatic routing promotion, no claim of leaderboard accuracy, and no claim of statistically representative accuracy across all questions/languages. Further work should test stricter grammar/arguments on a fresh holdout without relaxing the parser or silently repairing inputs.

### Verification and logs

- Fresh clean npm install with ONNXRUNTIME_NODE_INSTALL=skip; npm lifecycle scripts restricted by environment (logged). Baseline 78/78; final 82/82 regressions, four additional tests for disjoint frozen sample, strict exact numeric scoring, pinned data validation and paired reporting. Initial regression caught a test expectation inconsistent with the existing grouping contract (01,234 is accepted as 1234); corrected test and added reject case 1,23 before inference. Initial failing log retained.
- Node report verifier checks all 80 records against frozen manifest, recomputes scores, checks model IDs/weight hashes, exact calculator outputs and per-worker JSON/JSONL consistency.
- Independent Python verifier re-hashes actual upstream bytes, independently selects the sample, verifies all references and prompt/row hashes, parses numeric direct outputs with Fraction, interprets the accepted expressions using a restricted Python AST/Fraction (not eval), and recomputes all 80 correctness values and both paired tables. All 28 accepted tool expressions independently matched SDK exact results.
- Raw appended JSONL and per-worker JSON + aggregate report: bench/gsm8k-calculator-v17/. Reproduction scripts refuse to overwrite an existing run. Error records and completion metadata preserved; raw invalid pre-schema JSON is not accessible via BuiltinAI.call.
- No OS-level namespace rerun in this milestone; prior v0.12 native inference and v0.16 calculator namespace evidence retained. No new macOS/Windows/ARM or GPU coverage. No full GSM8K, multilingual, QA or vision retest.

### Reproduction

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm test
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:calculator:prepare
BUILTIN_AI_GSM8K_CALCULATOR_OUTPUT="$PWD/bench/gsm8k-calculator-reproduction" npm run bench:gsm8k:calculator
node scripts/verify-gsm8k-calculator-report.mjs bench/gsm8k-calculator-reproduction
python scripts/verify-gsm8k-calculator-oracle.py bench/gsm8k-calculator-reproduction
```

Use a fresh output directory. Public dataset/model preparation is online; inference uses the local verified files with JS transport restriction. No npm publication or external account usage. All prior validation notes and reports retained.

### Package verification

Linux glibc x64, Node v24.24.0, npm 11.21.3, AMD EPYC 9V74, 9 visible logical CPUs, 10,451,402,752 bytes total memory. After the benchmark, three independent npm CPU-mode consumers installed from the new tarballs, passed TypeScript checks and executed actual probes under JS offline guard. Full/text both returned Paris, extracted count=3, used measured small routing and native calculator tool result 351; full/tasks both produced normalized 384-dimensional embeddings and persisted/reloaded retrieval returning bank. All three returned exact 3/10 and rejected unsafe text, CLI -10 with empty cache remaining empty. Installed byte counts respectively 575,616,641 (full), 88,161,010 (text), 489,812,929 (tasks), excluding model weights and symlinks. No footprint reduction claim; standard install, optional QA/vision and cross-platform installs not repeated. Logs: bench/validation-v17-cpu.log, bench/package-install-cpu-results.json. Three artifacts contain compiled SDK, README and license; no bundled model weights or node_modules. All v0.16 validation and reports retained.

The primary next engineering opportunity is constrained expression generation (especially for small models) and testing its effect on new independently selected word problems, not broadening acceptance of unsafe expression strings.
