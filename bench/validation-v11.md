# local-ai v0.11.0 — validation

## New feature: measured model routing (opt-in)
- Separate model selection for generic text generation versus grammar-constrained extraction, derived from a fixed calibration dataset. Users select accuracy, warm mean latency, or peak process RSS as objective, optionally with a task-specific calibration success floor and pinned GGUF byte ceiling.
- A startup free-memory estimate filters candidates (1.5 GiB for Qwen 0.5B, 3 GiB for Qwen 1.5B). This is a heuristic, not a hard runtime resource guarantee. Measured auto routing fails rather than weakening constraints. It checks verified cache entries and can choose a lower-ranked eligible cached model when offline. Explicit model path and non-auto performance profiles remain overrides; legacy remains the default.
- Inspect a selected model without fetching weights using planGeneration/CLI route; onRoute reports the actual model choice before inference. Prepare supports prefetching the extraction route. Accepted queue work still drains on close. The package includes calibration evidence generated from the raw results, with a regression test proving they correspond to calibration rows only.

## Model comparison (fixed synthetic diagnostic)

28 predeclared English cases per model: 8 generation plus 8 extraction calibration cases; 6 generation plus 6 extraction held-out cases. Exact normalized text includes instruction-format compliance; exact extraction tests check field values after schema validation. One model per child process. One warmup before measurements. Temperature 0, 2,048 context, up to 24 generated tokens for text and 80 for extraction. Both pinned GGUF files verified against SHA-256. JavaScript offline transport guard enabled in benchmark children. No new npm runtime dependencies.

| Task / split | Qwen 0.5B | Qwen 1.5B |
| --- | ---: | ---: |
| Generation calibration | 5/8 | 4/8 |
| Generation held-out | 4/6 | 3/6 |
| Extraction calibration | 7/8 | 8/8 |
| Extraction held-out | 6/6 | 6/6 |
| Generation calibration mean | 852.49 ms | 1,008.51 ms |
| Extraction calibration mean | 934.42 ms | 10,730.68 ms |
| Whole-process peak RSS | 0.97 GiB | 2.03 GiB |
| GGUF bytes | 491,400,032 | 1,117,320,736 |

Source/answers/latencies: bench/routing-quality-results.json and bench/routing-fixtures.mjs. These are hand-written small tests, not a representative general model benchmark. The held-out rows were excluded from ranking. The 1.5B extraction mean includes a 51.1-second outlier on the Omar meeting prompt and another 16.4-second observation. Cannot infer that 1.5B is normally 11.5 times slower. Timing depends on hardware/host load and configuration; peak RSS is process-wide across both tasks, not model-only memory. Cold warmup times differ and do not support a controlled cold-speed comparison.

Default accuracy ranking within measured mode selects 0.5B for generation and 1.5B for extraction when both fit. Both latency and memory rank 0.5B first. The held-out accuracy policy scored 10/12, the same as using 0.5B for everything (0.5B 10/12; 1.5B 9/12). It has **not demonstrated a held-out improvement over always-small**. The small model extracted an incorrect name "Meeting with Omar" on one calibration item; larger corrected it, but both tied for held-out extraction. Both also produced incorrectly reasoned responses. Several larger-model text misses were semantically correct but violated required output formatting. All failures retained. This is why measured routing remains opt-in.

## Verification

- 57/57 regression tests passed, including seven new routing tests for calibration provenance, resource limits, model ordering, override precedence, offline cache fallback, cancellation, accepted-queue draining and callback isolation.
- 9/9 real-model integrations passed sequentially under JS offline guard, including actual selected 0.5B generation + 1.5B extraction, constrained small-only routing, previous multimodal, QA, native schema, retrieval, and loopback HTTP tests.
- Linux x64 / Node v24.24.0 only. No OS-level network isolation proof, cross-platform native inference verification, published npm package or name reservation. Neither confidence calibration nor broad factual correctness is established. Model routing does not retry incorrect or failed inference, perform cross-model fusion, or predict accuracy for an individual request. Specialized ONNX routes remain unchanged.

Previous milestone and limitations are preserved in bench/validation-v10.md. Reproduce the routing diagnostic using BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:routing. Run scripts/generate-routing-evidence.mjs only after reviewing new measurements.
- All three independent npm tarball installations passed smoke/type tests. Full and text editions exercised real budget-constrained measured generation and returned Paris; full and tasks editions passed embedding, index persistence and QA tests. Task-only strict TypeScript passed without skipLibCheck; full/text use skipLibCheck for upstream vendor declarations. See bench/package-install-results.json.
- Actual CLI route selected small for generation, medium for extraction under accuracy, small for extraction under latency. Both GGUF models and the speaker file passed audit; 63/69 ONNX assets verified. Six absent M2M100 assets were not used; see audit JSON. 
