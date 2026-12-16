# local-ai v0.27.0 — validation

## Milestone: review fixes (input validation, context safety, model residency, resumable downloads, server compatibility)

Addresses the in-depth review in `../REVIEW.md`, reproduced with the consumer apps in `../test-apps`.

- Inputs are validated before any model download or load (`InvalidInputError`): empty text, wrong types, URLs or missing files for media, unknown languages, OpenAI-style option names (`max_tokens` → "did you mean maxTokens?"), conflicting system prompts, specialized translation without `from`.
- Generation counts prompt tokens and throws `ContextOverflowError` instead of letting the runtime silently drop input; `contextSize` is capped at 131072 and at the model's trained context. The llama context and sequence are reused across calls.
- Models stay loaded across task switches (chat model plus an LRU of up to four ONNX pipelines); `lowMemory: true` restores the single-model behavior.
- Downloads resume via HTTP Range from a stable `<file>.partial`, abort after 60 s of inactivity instead of a 30-minute whole-file deadline, use a cross-process lock, and sweep legacy random-named partials older than an hour.
- `auto` now selects the 0.5B model (the bundled calibration shows no gain from 1.5B). `balanced` keeps the RAM-based choice.
- QA default answer margin 3 → 1; repeated quotes cite the first occurrence instead of abstaining.
- Server: background model prefetch with 503 + retry-after while downloading (deadline never cancels the download); any model name accepted and echoed; `response_format` json_object/json_schema; `stream_options.include_usage`; opt-in `allowedOrigins` with CORS preflight; specific 400/503 errors and stderr logging for unexpected failures.
- Default cache moved to a dedicated `~/.cache/local-ai-sdk` (respects `XDG_CACHE_HOME`).
- CLI: `--version`, typo suggestions for commands and flags, missing-input guidance, quiet output for cached models, TTY-aware progress, summarized `verify` (`--json` for details), `--allow-origin`, `--low-memory`, max-token truncation notice.
- Transformers.js warnings silenced (log level ERROR); Whisper language defaults to English explicitly.
- Default `ai` export is created lazily on first use.
- `speak()` synthesizes long text in sentence chunks; SpeechT5 previously dropped input after ~600 characters.
- Second, independent review (different model) found and this release fixes: CORS preflight now echoes requested headers (OpenAI SDK `x-stainless-*`); unbroken >400-character runs are no longer dropped from speech; the download lock is atomic (link of a pre-written token file), serializes holders within one process, refreshes its mtime and reclaims locks idle for 2 minutes instead of trusting possibly recycled pids; a 416 on resume restarts cleanly; a resumed download that fails verification is retried once from zero; the default `contextSize` is clamped to the model's trained context (only an explicit larger value throws); the token estimate reserves template overhead and no longer double-counts a chat system prompt; aborts (including breaking out of `stream()`) keep the reusable context; unsupported JSON schemas return `InvalidInputError` (HTTP 400); the lazy `ai` export supports `instanceof`/`in` and is not thenable; ONNX eviction happens after a successful load and disposal errors no longer block loading or closing; `close()` aborts library prefetch; the server accepts null options, empty `tools`, text-part content, and maps `stop`/`top_p`/`seed`/penalties; verified files from the pre-0.27 cache are reused.
- Tests: 122/122 (22 new in `test/review-fixes.test.mjs`).

Not changed: the `classify` result field is still `score` (renaming would break callers; documented as relative, not a confidence), no code formatter was applied (it would rewrite every file), the package name (decision pending; `localai` exists on npm), the `node-llama-cpp` type re-exports in public declarations (consumers with `skipLibCheck: false` see that package's own declaration errors), and the transitive `tar` advisory (upstream `cmake-js`).

# local-ai v0.26.0 — validation

## Milestone: bounded exact top-k retrieval and explicit batched search

Reused working v0.25.0 workspace after confirming latest Library archive SHA-256 a0f4af9cd4eb701348c18718489635f628d0fa8990f13b015c6e7e24ee449a9b. Baseline 96/96. Prior notes retained at bench/validation-v25.md.

Initial plan was a fresh multilingual classification evaluation/model comparison. Public Hugging Face model metadata and dataset endpoints returned HTTP 401 for all three model candidates and three language dataset requests (bench/validation-v26-model-research.log and bench/validation-v26-data.log); no login/credentials attempted. Instead made independent retrieval resource-efficiency progress using existing verified model cache and the cached OPUS-100 data from v0.25.0. No new model downloads or external inference.

- Exact cosine scan now retains a worst-first heap of at most k eligible candidates, rather than allocating/spreading all eligible chunks and sorting the entire candidate list. The same float32 vector storage, double-precision dot-product accumulation, clamping, threshold, tie-breaking by binary string document ID then chunk ordinal, and persisted index format remain. Complexity O(n*d + n*log k) worst-case and O(k) retained candidate memory rather than O(n) retained candidates; no ANN approximation. No measured RSS reduction claim.
- New SemanticIndex.searchBatch(queries, options) validates 1–16 nonempty queries (max 4,000 code units), captures the committed entries/dimension and options before asynchronous embedding, and embeds once before ranking every query over the captured snapshot. Returns per-query ordered result arrays; empty index returns empty arrays without inference. Invalid input/embedding, cancellation or wrong vector shape rejects entire batch. Existing search delegates to the one-query path and preserves the public signature. No routing or model changes. Batch is opt-in, since quantized/padded inference can alter results.
- Sparse or invalid embedding vectors explicitly rejected. Four added regression tests: independent exhaustive ordering and exact parity across thresholds/top-k/ties, concurrent mutation and caller input/options isolation, malformed batches/cancellation, and chunk ordinal tie ordering. Final **100/100** tests.

## Synthetic exact-vector search comparison

Reference compiled dist/semantic.js extracted directly from unchanged v0.25.0 release. Same deterministic xorshift 384-dimensional synthetic vectors for both indexes, precomputed outside timed operations. 100, 1,000, 5,000 and 10,000 chunks, limits 1, 5, 100; 60 paired timed queries per setting after 10 warm-up queries, alternating old/new execution order. Every result object (all fields and scores) is compared by strict deep equality: 720/720 paired queries exactly matched. Raw per-query timings preserved. Upper-middle sample medians (index floor(n/2)), ms:

| Chunks | k | v0.25 | v0.26 | Old/new ratio |
|---:|---:|---:|---:|---:|
| 100 | 1 | 0.159 | 0.109 | 1.45 |
| 100 | 5 | 0.139 | 0.213 | 0.65 |
| 100 | 100 | 0.124 | 0.115 | 1.08 |
| 1,000 | 1 | 1.190 | 0.525 | 2.27 |
| 1,000 | 5 | 1.182 | 0.531 | 2.23 |
| 1,000 | 100 | 1.206 | 0.583 | 2.07 |
| 5,000 | 1 | 6.908 | 3.089 | 2.24 |
| 5,000 | 5 | 6.640 | 3.191 | 2.08 |
| 5,000 | 100 | 6.928 | 3.359 | 2.06 |
| 10,000 | 1 | 17.825 | 7.995 | 2.23 |
| 10,000 | 5 | 19.109 | 8.870 | 2.15 |
| 10,000 | 100 | 19.960 | 8.860 | 2.25 |

This isolates vector scoring/selection from model inference, so not an end-to-end 2x speed claim. At 100 chunks k=5 slower; retained as negative result. One host/session, no randomized repeated runs or memory profiler.

## Real-model batch behavior (previously used holdout; regression not fresh quality evidence)

Reused v0.25.0 frozen OPUS-100 row hashes, English/French and English/Arabic, same four directions and one chunk per target sentence. Cached compact and multilingual q8 MiniLM, CPU two threads, index embedding batch size 8, query batch size 8. Queries and corpora identical. Single/batch execution order alternated by group, both warmed; collect top-five IDs and scores. 398 paired query comparisons per model (796 pairs, 1,592 query evaluations), all completed. Independent Python audit checks coverage, rank IDs, score bounds/order, metrics and synthetic timing summaries.

| Model | Single correct top-1 | Batch correct top-1 | Exact top-1 agreement | Exact ordered top-5 agreement | Single total query ms | Batch total query ms |
|---|---:|---:|---:|---:|---:|---:|
| Compact | 131/398 | 131/398 | 351/398 | 97/398 | 2358.05 | 3716.32 |
| Multilingual | 354/398 | 352/398 | 396/398 | 214/398 | 6508.48 | 5611.16 |

Compact batched inference was ~57.6% slower and had material rank variation despite unchanged aggregate top-1. Multilingual was ~13.8% faster in this run, but lost two correct top-1 queries. Maximum common candidate score differences and per-direction results in JSON/logs. Single query accuracy exactly matches v0.25's 131 and 354. Padding/quantization and native runtime numerical effects can make batch results differ; not proven which effect dominates. Do not automatically batch or market as universal speedup. No independent new multilingual quality corpus due HTTP 401 blocker.

## Reproduce

From source with npm dependencies and v0.25.0 release:
```sh
npm test
unzip -q /path/to/local-ai-v0.25.0.zip 'local-ai/dist/*' -d /tmp/local-ai-v25-reference
# Dist is ESM; supply package metadata in reference root
printf '{"type":"module"}\n' >/tmp/local-ai-v25-reference/local-ai/package.json
node bench/search-heap.mjs /tmp/local-ai-v25-reference/local-ai/dist/semantic.js
# Restore prior OPUS JSON exactly as in bench/validation-v25.md; validate raw hashes.
export LOCAL_AI_CACHE_DIR="$PWD/.integration-cache"
node --import ./test/offline-guard.mjs bench/search-batch-real.mjs compact
node --import ./test/offline-guard.mjs bench/search-batch-real.mjs multilingual
python3 bench/verify-search-v26.py
```
Harness refuses overwriting reports. Move existing matching reports before reruns.

## Release verification

Linux x64 Node v24.24.0. Packed full 64,027 bytes; text 63,666; tasks 63,647. Version and every compiled SDK file byte-for-byte verified against all npm tarballs. No weights/node_modules bundled. No publishing or account access. Native Linux network namespace test exited 0: loopback only, no external routes, ENETUNREACH before and after; real GGUF generation/extraction and compact/multilingual ONNX retrieval, classification, label rankers and batch retrieval ['train','cat'] passed.

Windows, macOS, ARM, GPU, standard install mode, vision, speech, translation, grounded QA and larger NLI not rerun. v1.0 cross-platform release criteria remain open.

Independent CPU-mode npm package consumer suite exited 0. All three tarballs installed in separate consumer projects with pinned native CPU dependencies and lifecycle scripts disabled. Strict TypeScript checks passed (skipLibCheck for llama.cpp editions). Full/tasks returned ['bank','train'] for new batch retrieval and passed multilingual and compact real embedding/classification probes; full/text real GGUF generation/extraction passed and text excluded runtime rejection passed. Installed bytes excluding weights: full 575,652,633; text 88,194,819; tasks 489,848,737. Reports in bench/package-install-cpu-results.json and bench/validation-v26-cpu.log. No claim that standard install works across platforms.
