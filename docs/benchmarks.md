# Benchmarks and diagnostics

Moved from the README. These sections document how routing evidence and model comparisons were produced; they are not needed to use the SDK.

## Measured generation routing (opt-in preview)

The original performance profiles stay unchanged. The measured policy uses a bundled English calibration, not model size or an unverified confidence score. It distinguishes generic generation from schema-constrained extraction. It is available in full and text editions.

```ts
const ai = new BuiltinAI({
  routing: 'measured',
  routingGoal: 'latency', // accuracy (default) | latency | memory
  minCalibrationAccuracy: 0.5, // optional task-specific observed success floor
  maxModelBytes: 600_000_000,  // optional pinned GGUF size cap, not RAM
  onRoute: plan => console.log(plan.modelId, plan.reason)
})
try {
  console.log(await ai.planGeneration('generate')) // inspect; no downloads
  console.log(await ai.planGeneration('extract'))
  console.log(await ai.generate('Explain gravity in one sentence.'))
} finally { await ai.close() }
```

```sh
builtin-ai route --routing measured --generation-task extract
builtin-ai pull --routing measured --generation-task extract
builtin-ai generate --routing measured --routing-goal latency "Explain gravity"
builtin-ai route --offline --routing measured --max-model-bytes 600000000
```

- Eligibility uses startup free-RAM heuristics (1.5 GiB small, 3 GiB medium), optional pinned weight bytes and optional minimum observed calibration success. These do not guarantee a model fits in RAM or currently meets a latency/accuracy target. The memory goal ranks by whole-process peak RSS measured on one CPU host, not exact per-model RAM.
- Accuracy ranks by calibration exact-match success, then smaller weights; latency ranks by warm calibration mean milliseconds; memory ranks by whole-process peak RSS. The calibration measured only eight prompts per task per model. No live prediction per prompt. Results are affected by hardware, context, decoding and workload, especially GPU or custom backends.
- When offline, only eligible verified cached models can be selected; if the best candidate is missing, the next eligible cached one is used. No eligible model means an explicit error, not an unverified download, weakened floor, or retry of a failed inference. Online planning does not prefetch; prepare(signal, task) fetches the selected model. An explicit modelPath or non-auto performance takes precedence. Budget, goal and floor require measured auto, and conflicting combinations throw.
- ai.model remains the backwards-compatible legacy profile model. For measured routing, inspect the actual per-request choice with planGeneration or onRoute. generate, streaming, chat, generative summaries/translation use generic generation evidence; constrained generation/extract/call use extraction evidence. Specialized ONNX task routes are unchanged; no new accuracy claims for those tasks.
- This diagnostic selected 0.5B for generic generation and 1.5B for extraction by calibration accuracy; on held-out extraction both tied. Latency and memory selected 0.5B for both. The measured policy is intentionally opt-in because these synthetic data do not establish broad superiority. Real results, failures, and timings: bench/routing-quality-results.json.

## Independent public-dataset generation diagnostic

The source release includes a reproducible direct-answer comparison of both pinned Qwen models on 24 BoolQ validation rows, deterministically sampled across all 3,270 rows by a fixed SHA-256 ranking. The frozen manifest pins selected row hashes, expected labels and prompt hashes. Public dataset preparation uses the Hugging Face rows API explicitly; model inference uses verified local weights, CPU, and the test-only JavaScript transport guard.

```sh
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:boolq:prepare
BUILTIN_AI_BOOLQ_OUTPUT="$PWD/bench/boolq-reproduction" npm run bench:boolq
```

Choose a fresh output directory for each run. Partial JSONL logs are retained; existing logs are never overwritten. Strict yes/no scoring rejects ambiguous output; label-level correctness, paired correctness, time and whole-process peak RSS are recorded. This small English diagnostic is not an official full benchmark score or evidence of no training contamination; no routing promotion is based on it. Raw dataset text is not bundled. See the frozen manifest `bench/boolq-manifest.json` and observed run `bench/boolq-v14/`.

### Arithmetic reasoning (GSM8K)

The next independent diagnostic tests 20 deterministically selected rows from the public GSM8K test split (1,319 rows), with a pinned upstream commit and whole-file SHA-256 plus row/prompt hashes. Both pinned Qwen GGUFs receive an identical prompt to show brief calculations and finish with a new line containing `####` and the numeric answer. A fixed 96-output-token CPU budget is part of the protocol. Strict exact decimal matching distinguishes wrong numeric answers from missing/malformed final markers; completion-length limits and runtime errors are recorded separately. No partial-answer heuristics or model-output-dependent prompt tuning. In particular, a truncated response without a valid final answer is a failure, not proof that the underlying arithmetic reasoning was wrong.

```sh
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:prepare
BUILTIN_AI_GSM8K_OUTPUT="$PWD/bench/gsm8k-reproduction" npm run bench:gsm8k
node scripts/verify-gsm8k-report.mjs bench/gsm8k-reproduction
```

Use a fresh output directory. Public data preparation is online, model inference is offline with the JS transport guard. The source manifest and observed run are in `bench/gsm8k-manifest.json` and `bench/gsm8k-v15/`; raw dataset text is not bundled. These are small English diagnostic samples, not full benchmark leaderboard scores or evidence of training-contamination absence. Routing calibration is unchanged.

An exploratory follow-up (chosen after observing output-budget failures in the initial protocol) uses the same questions with a separate frozen prompt/schema manifest, a 32-token limit, native JSON grammar and Ajv validation. It requires one safe integer field `answer`. This is a practical format/accuracy diagnostic, not an independent holdout: changing both the prompt and schema prevents attributing any improvement to grammar alone. Valid JSON does not establish numerical correctness.

```sh
npm run bench:gsm8k:structured:prepare  # uses already cached public inputs, no network
BUILTIN_AI_GSM8K_STRUCTURED_OUTPUT="$PWD/bench/gsm8k-structured-reproduction" npm run bench:gsm8k:structured
node scripts/verify-gsm8k-structured-report.mjs bench/gsm8k-structured-reproduction
```

See `bench/gsm8k-structured-manifest.json` and `bench/gsm8k-structured-v15/`.

### Calculator-assisted word problems (independent project holdout)

The v0.17 source benchmark freezes a different 20-row sample from the same pinned public GSM8K test split, excluding all earlier v0.15 rows. It compares strict direct numeric responses (32 output tokens) with explicit calculator calls (64 output tokens) on both CPU models. Exact rational scoring accepts equivalent decimals/fractions and rejects prose, equations, missing answers and malformed expressions. Tool expressions, returned values, errors, paired outcomes, completion metadata, latency and whole-process peak RSS are retained. No user inputs are sent to a remote inference provider. Public data/model preparation requires downloads; benchmark workers use verified cache and the JavaScript offline guard. This is a small English diagnostic, not a full benchmark or proof against training contamination. The different prompts and budgets do not isolate the effect of tool use. No automatic calculator routing or runtime SDK change is made.

```sh
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:calculator:prepare
BUILTIN_AI_GSM8K_CALCULATOR_OUTPUT="$PWD/bench/gsm8k-calculator-reproduction" npm run bench:gsm8k:calculator
node scripts/verify-gsm8k-calculator-report.mjs bench/gsm8k-calculator-reproduction
```

Use a fresh output directory. See `bench/gsm8k-calculator-manifest.json`, `bench/gsm8k-calculator-v17/` and `bench/validation-v17.md` for the observed results and limits.

### Constrained expression generation (v0.18 holdout)

The new paired evaluation compares the unchanged calculator tool with the opt-in native grammar on 20 additional, hash-ranked GSM8K test rows excluding both earlier samples. Prompts, tool schema, temperature and output budget are held constant. The grammar is the experimental difference; backend generation, runtime validation and exact arithmetic are unchanged. See `bench/gsm8k-constrained-v18/` and `VALIDATION.md`. No routing policy is changed.

```sh
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:constrained:prepare
BUILTIN_AI_GSM8K_CONSTRAINED_OUTPUT="$PWD/bench/gsm8k-constrained-reproduction" npm run bench:gsm8k:constrained
node scripts/verify-gsm8k-constrained-report.mjs bench/gsm8k-constrained-reproduction
python scripts/verify-gsm8k-constrained-oracle.py bench/gsm8k-constrained-reproduction
```


