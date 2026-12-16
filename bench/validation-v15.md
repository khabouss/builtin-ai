# local-ai v0.15.0 — validation

## Milestone: independent arithmetic reasoning and exploratory native structured answer diagnostic
Highest-semver Library release v0.14.0 was verified against the surviving workspace archive (SHA-256 67150b8de58a80b80e116c82bfa0335214509b1b4e3a4399ade30da2bc9dd677); reused its working source, dependencies and verified model cache without unnecessary downloads. Baseline regression 65/65 passed. SDK runtime, routing calibration, dependencies and explicit overrides remain unchanged. This is a benchmark and verification tooling release.

## Primary independent public benchmark
GSM8K test data: https://github.com/openai/grade-school-math, pinned commit 3101c7d5072418e28b9008a6636bde82a006892c, file grade_school_math/data/test.jsonl, full-file SHA-256 3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14, 1,319 rows. Fixed SHA-256 ranking of protocol+row index selected 20 unique rows without filtering by label or model response. Manifest includes exact source hash, selected row hashes, expected decimal answers and prompt hashes; mismatches fail closed. Dataset preparation explicitly fetches public data, not user inputs. Raw question/reference dataset texts are not bundled.

Both pinned Qwen2.5 Instruct Q4_K_M GGUF weights verified by ModelStore preflight. CPU, SDK offline mode, JS transport guard, separate processes, context 2048, temperature 0, one warmup; identical brief calculation prompt and 96 maximum output tokens. Strict exact-decimal scorer requires exactly one final #### marker line followed only by the numeric answer (no floating point rounding). Missing, malformed, ambiguous or wrong answers fail. Length limits and errors reported independently. No post-hoc extraction of intermediate numbers.

Linux glibc x64 Node v24.24.0/npm 11.21.3, AMD EPYC 9V74, 9 logical CPUs visible, 10,451,402,752 bytes reported total memory. Timing includes SDK overhead; RSS whole process.

| Model | Correct | Invalid final marker/format | Wrong valid number | Runtime errors | Length-limited outputs | Mean ms | Warmup ms | Peak RSS bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | 0/20 | 18 | 2 | 0 | 15 | 1784.9820 | 2792.0736 | 930381824 |
| Qwen2.5 1.5B | 0/20 | 20 | 0 | 0 | 17 | 3476.9336 | 3417.1812 | 2126508032 |

Paired: both correct 0, small only 0, medium only 0, both wrong 20. The primary experiment is a negative result: these prompts and budget failed to elicit correct strictly scored outputs. The 32 length-limited responses and 38 invalid final markers are important confounds; zero strict accuracy under these settings does not prove zero arithmetic capability. No benchmark-specific prompt tuning or scorer changed after primary evaluation. No official full GSM8K leaderboard comparison, and training contamination is unknown.

## Exploratory follow-up (not independent holdout)
After seeing the primary format/budget failure, froze a separate native structured-answer prompt/schema manifest on the same 20 questions. Integer answer only (all 20 sampled reference values are integers); 32 max output tokens, native llama.cpp grammar, Ajv validation, additionally safe-integer checked. No intermediate reasoning requested. Same model IDs, CPU and context/temperature. This changes prompt, decoding constraint and output budget jointly, so does not isolate causal grammar impact. This is explicitly exploratory and cannot serve as independent model-selection evidence. Initial package build overlapped the start of this exploratory run; timings should be treated as indicative, not a controlled comparison across protocols.

| Model | Correct | Invalid JSON/field | Wrong valid number | Runtime errors | Length-limited outputs | Mean ms | Warmup ms | Peak RSS bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | 2/20 | 0 | 18 | 0 | 0 | 626.6308 | 1659.9492 | 997670912 |
| Qwen2.5 1.5B | 2/20 | 0 | 18 | 0 | 0 | 1199.0323 | 3465.0601 | 2150670336 |

Paired structured: both correct 0, small only 2, medium only 2, both wrong 16. 40/40 outputs passed JSON/schema/integer validation, but only 4/40 were numerically correct. This verifies that syntax guarantees are not correctness guarantees. Do not present these models as reliable calculators; explicit deterministic application tools are advisable for computation, with validated inputs. Larger model did not improve observed structured accuracy on this sample and consumed more time/RSS. No routing promotion from this data.

## Evidence and verification
- Primary raw records and report: bench/gsm8k-v15/; frozen manifest bench/gsm8k-manifest.json.
- Exploratory raw records and report: bench/gsm8k-structured-v15/; separate frozen prompt/schema manifest bench/gsm8k-structured-manifest.json.
- Independent report verification checked 40 primary and 40 exploratory records against respective JSONL, model IDs/hashes, frozen reference labels, exact scoring and paired counts. Logs bench/validation-v15-verify.log and bench/validation-v15-structured-verify.log.
- Final regression suite 72/72 passed; baseline 65/65. Seven new tests cover deterministic sampling, exact decimal and strict marker scoring, manifest tampering, incomplete log rejection, paired counts, safe integer validated output and separation of prompt from expected labels.
- All negative model outputs preserved, including all numerical errors and truncated completions. No runtime inference errors in either experiment. No new representative multilingual, multimodal, GPU, OS namespace or cross-platform claim.
- Previous BoolQ report remains unchanged, v0.14 validation preserved as bench/validation-v14.md.

## Reproduction
```sh
npm ci
npm run build
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:gsm8k:prepare
BUILTIN_AI_GSM8K_OUTPUT="$PWD/bench/gsm8k-reproduction" npm run bench:gsm8k
node scripts/verify-gsm8k-report.mjs bench/gsm8k-reproduction
npm run bench:gsm8k:structured:prepare
BUILTIN_AI_GSM8K_STRUCTURED_OUTPUT="$PWD/bench/gsm8k-structured-reproduction" npm run bench:gsm8k:structured
node scripts/verify-gsm8k-structured-report.mjs bench/gsm8k-structured-reproduction
```
Use fresh output dirs; partial logs retained, no overwrites. JS offline guard is not OS network isolation. Source release contains code, compiled SDK, npm tarballs, validation notes and raw results; no node_modules/model weights. No npm publishing.

### Package verification
Final three v0.15.0 tarballs built after documentation and benchmark scripts were complete. All three independent CPU-install consumer probes passed: TypeScript strict API checks (skipLibCheck on llama editions), full/text generation Paris, measured small routing and constrained extraction count=3; full/tasks normalized 384-dimensional embeddings and persisted semantic retrieval bank. Optional QA/vision probes were not enabled. Standard install mode not repeated; v0.14/v0.13 evidence preserved. See bench/validation-v15-cpu.log and bench/package-install-cpu-results.json.
