# local-ai v0.8.0 — validation

The v0.7 archive was restored from the saved Library release after scratch cleanup. Its SHA-256 matched the original exactly: `6d7e6b9cdf18cf937aa10f568995ce39ca7aa16a9d177c9078276d1831b7ca6d`. Previous benchmark data and the v0.7 report are retained under `bench/`; they are historical, not new v0.8 measurements.

## Scope

- Default SDK retains the two inference runtimes and existing API.
- Text preview package omits Transformers.js; SDK reports a clear missing-runtime error before attempting model downloads. Loopback HTTP model discovery reflects the installed runtime.
- Task preview package omits llama.cpp and exposes seven specialized methods (including specialized summarization and explicit-source translation). Its public TypeScript entry does not import llama.cpp declarations.
- `doctor` reports runtime module resolution only. It does not certify native initialization, support on another platform, or presence of model weights.
- Per-store download deduplication now gives each caller independent cancellation. The underlying transport aborts when the last waiter cancels. No cross-process deduplication is claimed.
- Pinned GGUF downloads reject oversized responses and do not publish invalid files.

## Automated regression evidence

`npm test`: TypeScript build and **33/33** tests passed on Linux x64 / Node v24.24.0. Six new tests cover both GGUF and ONNX caller-independent cancellation, last-waiter cancellation and retry, GGUF oversized response rejection, and task-profile routing. Existing tests continue to cover model integrity, explicit structured output, runtime switching, queueing, loopback HTTP limits, media parsing, and cancellation.

## Dependency installation

A clean `npm ci` in the restored project installed 171 packages from the lockfile. Three independent npm consumer installations of the initial v0.8 tarballs succeeded on Linux: full (1,226,349,280 bytes), text (741,553,015 bytes), and tasks (486,772,672 bytes). Each ran real cached inference with the JavaScript offline transport guard, the full edition returned Paris and 384 embedding dimensions, text returned Paris and rejected missing ONNX at both SDK and HTTP boundaries, and tasks returned normalized embeddings without llama.cpp. These figures include node_modules files and exclude cached weights, dependency install time, and the npm cache. Final updated-artifact checks are recorded separately below.

npm 11 emitted warnings about dependency install scripts not covered by allowScripts. No settings or approvals were modified. A repeat installation in tmpfs was killed under memory pressure; the reproducible harness uses a disk-backed sibling directory, not underneath the project's node_modules resolution path.

## Limits

- Only this Linux x64 environment has been exercised. No published npm packages or registry name claims.
- Native-level offline isolation was unavailable in the previous environment; the current tests use a JavaScript guard, not an OS sandbox.
- Memory/disk footprint varies by platform and transitive dependency resolution. Model weights must be downloaded once.
- No new general model accuracy claim. The v0.7 translation, generation, vision and thread evaluations remain historical small diagnostics.
- A repeat fresh install can still fail depending on platform, dependency registry access, or native prerequisites; runtime resolution does not guarantee inference.

## Final release artifact checks

The final tarballs (after the shared-download changes) were installed in three independent disk-backed consumer projects outside the development package tree. All three passed real inference and TypeScript checks. The strict task-only check ran without skipLibCheck; full and text use skipLibCheck for upstream vendor declarations.

| Edition | Installed bytes (recursive stat) | Runtime inference and typing |
| --- | ---: | --- |
| full | 1,230,876,379 | Paris, normalized 384D embedding, TypeScript |
| text | 743,421,750 | Paris, missing-ONNX rejection, chat-only HTTP model list, TypeScript |
| tasks | 489,743,423 | Normalized 384D embedding, missing llama.cpp, source-language guard, TypeScript |

Compared with the full installation, the final text edition is 39.6% smaller and the task edition is 60.2% smaller by that measurement. Raw JSON: `bench/package-install-results.json`. Reproduce with `npm pack && npm run pack:profiles`, then `BUILTIN_AI_TEST_CACHE=/path/to/cache npm run test:packages`. Each test installs the actual tarball via npm; no development dependency symlinks. The package tarballs do not contain model weights or node_modules.

**5/5 real-model integration tests** passed with the offline JavaScript transport guard on restored default assets: CPU embedding, grammar/chat, classification, multimodal translation/summarization/captioning/transcription/TTS, and loopback API. Separately, the optional verified Florence-2 model was freshly downloaded using the revised store and captioned the red-square fixture offline. It returned a nonempty caption; this is a smoke test, not an accuracy benchmark.

The v0.8 cache audit verified 58 of the 65 pinned assets; the workspace cleanup removed all weights, and the seven files belonging to Qwen 1.5B and M2M100 were not needed or restored for this run. These were verified in v0.7, not reverified in v0.8. All assets used in the current integration tests passed integrity checks. See `bench/cache-audit-v08.json`.

Two preliminary harness issues were diagnosed and corrected before the final successful consumer checks: a tmpfs installation was killed by memory pressure, and a consumer nested inside the source tree could resolve an omitted dependency from its ancestor. The final sibling-directory harness checks actual absence via module resolution and removed each consumer after testing.
