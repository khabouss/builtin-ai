# local-ai v0.7.0 — test before trust

Environment: Linux x64, Node.js 24.24.0, CPU only. No external inference API.

## Verified behavior

- TypeScript build and 27/27 regression tests passed.
- Four real-model integration tests passed in offline mode, covering all seven ONNX task adapters, native JSON grammar, generation/chat, and both speech directions.
- Additional real-model HTTP integration passed: Qwen chat, streaming SSE and MiniLM embeddings over loopback; not just an injected or mocked model.
- Both built-in GGUF Qwen models (491,400,032 and 1,117,320,736 bytes) downloaded/verified using immutable revisions and SHA-256.
- Ten ONNX model/vocoder repository manifests, containing 62 files, and a separate speaker asset: all files audited valid against upstream pinned metadata. LFS file hashes are SHA-256; regular Git blobs use upstream Git SHA-1 object identities.
- Fresh-cache real download of MiniLM through the new verified store passed; subsequent offline embedding returned 384 values.
- Tests reject tampered files, oversized responses, path traversal and unverified model overrides without explicit opt-in; old cache reuse is verified before copying.
- HTTP compatibility is still a subset, not a full OpenAI implementation.
- Cross-platform CI configuration exists, but macOS/Windows execution is not verified.

## v0.7 reliability and offline evidence

- FIFO queue: maximum waiting capacity and zero-wait mode, correct queue recovery after failure, immediate waiting cancellation, close drains and disallows new calls, and active non-cooperative responses discarded after cancellation.
- HTTP: fixed and chunked request bodies yield 413 above limit; invalid Host and Origin yield 403; invalid content type yields 415; malformed JSON yields 400; saturated server yields 503 and Retry-After; non-cooperative backend yields 504 but retains its slot until settled. Socket disconnect cancels inference; high pending streaming writes trigger connection destruction. Idempotent shutdown tested.
- Native Qwen chat integration asserts normal completion and actual token-limit termination at one token. Runtime token counts are reported for native non-streaming chat; custom backends may omit metadata, and embedding/stream accounting is not implemented.
- Re-ran the five real-model integrations with `node --import ./test/offline-guard.mjs --test test/*.integration.mjs` and cached/offline environment variables. Guard self-check rejects nonlocal fetch and Node TCP socket connections. This demonstrates no external connections via those JavaScript transports during tested inference. OS-level network tracing and isolation (`strace`, `unshare -n`) were denied by the environment, so native-level absence of network traffic is not independently proven.
- Re-audited all 65 pinned assets (62 ONNX files, 2 GGUF files, 1 speaker asset) successfully. The JavaScript guard is a test harness, not a production security boundary.
- All earlier model comparisons below are retained as historical results, not re-run measurements in this release unless stated.

### Vision (three real sample photos, cached, four ONNX threads)

The reproducible diagnostic uses scikit-image 0.26.0 example data. The photos are obtained via the optional benchmark fixture generator, not included in the SDK. ViT-GPT2 matched the target concept on 2 of 3 photos; pinned q4 Florence-2 matched 3 of 3. It said an astronaut was a man holding a brown bear, and invented a green-and-white stripe on a cat's face. The coffee caption was correct. Florence identified a woman in a space suit, coffee with spoon/saucer, and a cat with green eyes. It is opt-in because it is slower in warm calls: ViT-GPT2 603 and 879 ms versus Florence-2 2538 and 2919 ms. First-call load-inclusive timings were 4605 ms and 5041 ms respectively. Keyword checks do not count hallucinated extra details. A non-empty caption is NOT evidence of correct image understanding. This is a small diagnostic, not an overall accuracy estimate. Exact captions and timings are in `bench/vision-quality-results.json`.

## Model comparisons

All diagnostic results are in `bench/*.json`. Scripts are reproducible with `npm run bench:translation`, `npm run bench:generation`, `npm run bench:threads`. The small hand-written datasets were created for this project; results are not general quality claims.

### English→French (8 single-text requests; cached weights, 4 ONNX threads)

| Model | Mean character n-gram F score | Total elapsed including first model load |
| --- | ---: | ---: |
| M2M100 418M | 0.7872 | 13.285 s |
| OPUS en-fr | 0.9333 | 2.319 s |

OPUS was promoted for this tested pair only. It is not perfect: "without charging the customer" was translated as "sans charger le client", a misleading financial phrase. M2M100 remains the general fallback for untested pairs. MarianTokenizer emits an upstream warning that its fast tokenizer may be slightly inaccurate.

### Generation (9 strict exact-match questions/extractions)

| Profile | Model | Exact passes | Total elapsed |
| --- | --- | ---: | ---: |
| fast | Qwen 0.5B | 6/9 | 6.698 s |
| quality | Qwen 1.5B | 5/9 | 13.255 s |

The larger model did answer the Morocco capital question correctly (smaller model said Maputo), but it had two verbose-format failures and extracted the wrong guest count on one schema-constrained example. Neither model is a reliable factual authority. Larger model size does not guarantee better instruction following or correct structured contents.

### CPU threads (one short-input embedding diagnostic; cached)

Median per warm inference: runtime default 3.199 ms, one thread 1.733 ms, two threads 1.806 ms, four threads 2.723 ms, eight threads 2.545 ms. Two threads also had the best measured p90 (2.121 ms). These are small workload, single-host measurements. The embedding default now caps at two threads; other tasks remain configurable.

## Remaining for v1.0

- Representative evaluation datasets for translation, speech, vision and instruction following; caption quality remains imperfect, despite an improved opt-in model.
- Native CPU compatibility and quality gates across Windows, macOS, and Linux; no claim that CI passed on untested platforms.
- More comprehensive OpenAI compatibility, active native cancellation, full accounting and dependency-footprint optimizations.
- Actual model/asset provenance is recorded, but hash verification is not a security sandbox for arbitrary user-supplied models.
- This package has not been published or pushed to a remote repository.

## Packed artifact

`npm pack` produced a tarball with compiled ESM, declarations, README and license only, no model weights or dependencies. Extracted tarball CLI listed the new captioning route and answered "Paris" using cached Qwen in offline mode, with dependencies linked to the existing tested installation. This is a packed-code smoke test, not a fresh dependency installation or all-platform verification.
