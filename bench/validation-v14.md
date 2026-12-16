# local-ai v0.14.0 — validation

## Milestone: independent public-dataset CPU quality diagnostic
Restored highest-semver Library release v0.13.0 (SHA-256 a20ad372e4f4e811c3565a4b811a46cba8c53f2fa49ac54b9842d5637d9f7606). Locked dependency installation and baseline regression suite passed (61/61). This release adds a reproducible benchmark protocol, not an SDK API or default routing change.

### Data and method
Public BoolQ validation rows from https://huggingface.co/datasets/google/boolq (Hugging Face rows API). SHA-256 ranking of protocol + row index, 24 rows without replacement across all 3,270 validation rows, selected before model evaluation without label or model-output filtering. The exact indices, row hashes, expected labels and prompt hashes are in bench/boolq-manifest.json. The source is an upstream rows API, not a pinned commit; mismatched rows/prompt hashes fail closed on reproduction. Raw passage/question text is not bundled. Label counts: 15 yes, 9 no. Always-yes sample baseline 15/24 (62.5%).

Both pinned Qwen 2.5 Instruct Q4_K_M GGUFs (hashes verified by ModelStore) ran in separate processes, CPU-only, offline with test-only JS transport guard, same context 2048, temperature 0, max 8 output tokens, one warmup. Strict yes/no match after whitespace, case and optional period normalization; explanations, ambiguous output, errors count as incorrect. Each trial stores raw response, expected label, elapsed time and completion metadata. Model weight downloads completed before final timed run. Linux glibc x64, Node 24.24.0, npm 11.21.3, AMD EPYC 9V74, 9 logical CPUs visible, 10,451,402,752 bytes reported total memory.

## Observed results (not official full benchmark)
| Model | Correct | Yes correct | No correct | Invalid outputs | Inference errors | Mean ms | Warmup ms | Peak RSS bytes | Weight bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | 15/24 | 10/15 | 5/9 | 0 | 0 | 666.8827 | 1751.8257 | 949202944 | 491400032 |
| Qwen2.5 1.5B | 18/24 | 12/15 | 6/9 | 1 | 0 | 1378.8168 | 3471.0010 | 2166517760 | 1117320736 |

Paired: both correct 15, small only 0, medium only 3, both wrong 6. Larger model improved 12.5 percentage points on this sample, with ~2.07x latency and ~2.28x peak process memory. Small model matched majority-label baseline; larger exceeded it by 3 correct. Larger model's one format failure was a truncated explanation (row 2766), explicitly counted wrong. No significance or universal ranking claim; training contamination unknown. No tuning/promotion of existing measured-routing evidence: this sample is small, English only, binary passage comprehension only, and not a general generation/extraction benchmark.

Recorded report: bench/boolq-v14/report.json; raw per-model JSONL and JSON in the same directory. Independent verifier recomputed all 48 output scores, compared raw logs and report, checked model IDs/hashes and frozen row membership and paired counts (bench/validation-v14-verify.log).
Initial attempts to pull models started before npm ci finished and failed with ERR_MODULE_NOT_FOUND; logs retained and pulls retried after successful baseline install. Initial benchmark started before the larger model finished downloading; the small-model run completed, but the larger model failed verification. Initial logs and partial run preserved as bench/validation-v14-boolq-initial.log and bench/boolq-v14-initial/. Added preflight verification of both weights before starting final comparison; repeated small timing only to obtain an uncontended same-host comparison.

## Regression and real-model checks
- Final regression 65/65 passed, including four new tests (deterministic selection, strict normalization, manifest tamper rejection, incomplete/paired report handling).
- Source integration: 3/3 passed with real cached models and JS network guard: MiniLM retrieval/persistence/provenance; measured small-model weight-budget routing; real accuracy routing switching between small generation and medium extraction. No change to routing, explicit model overrides, privacy or runtime dependencies.
- Three npm tarballs rebuilt at 0.14.0, package names/version and compiled dist entries checked byte-for-byte against source dist, no weights or node_modules bundled. See bench/validation-v14-artifacts.log.

## Reproduction
```sh
npm ci # optionally ONNXRUNTIME_NODE_INSTALL=skip for CPU
npm run build
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
npm run bench:boolq:prepare
BUILTIN_AI_BOOLQ_OUTPUT="$PWD/bench/boolq-reproduction" npm run bench:boolq
node scripts/verify-boolq-report.mjs bench/boolq-reproduction
```
The source-only benchmark uses an explicit dataset download step; inference does not send prompts externally. Choose a fresh output directory. The JS guard is not OS isolation. No new OS-namespace verification, cross-platform, GPU, vision/speech, multilingual or broader model quality claim in this milestone. Prior release results preserved in bench/validation-v13.md and historical reports. Not published to npm.

### Independent package consumers
All 3 CPU-mode independent npm consumers (full, text, tasks) installed v0.14.0 tarballs using the tested opt-in recipe, passed TypeScript checks and real inference probes under the JS guard. Full and text returned Paris, routed to the measured small model and produced constrained extraction count=3; full and tasks generated 384-dimensional embeddings and retrieved bank from the persisted index. QA and vision optional probes were not enabled. Standard install mode not repeated in this milestone (v0.13 evidence preserved). Report: bench/package-install-cpu-results.json; logs: bench/validation-v14-cpu.log.
