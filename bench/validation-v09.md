# local-ai v0.9.0 — validation

## New functionality

- In-process exact cosine retrieval on normalized float32 vectors; built-in default pinned MiniLM model with identity (repository + immutable revision + quantization + preprocessing).
- A standalone SemanticIndex accepts an injected embedding function and explicit identity; built-in BuiltinAI/createIndex and openIndex use the default pinned model (custom task backends must supply an explicit ID).
- Document-level atomic upsert, deletion, ordinal/source offsets, Unicode-aware splitting, deterministic ties and configurable top-k/score cutoff.
- Versioned local snapshot format with portable float32 little-endian base64 encoding. Atomic rename, structural validation, model identity mismatch handling, and file/corpus/vector capacity limits. Not encrypted or cryptographically authenticated; no multi-process transaction guarantee.
- CLI index/search available to full and tasks editions. Text edition does not install the built-in embedding runtime, but can use a caller-supplied embedder through the standalone index.

## Regression evidence

- TypeScript build and **45/45 regression tests** passed on Linux x64 / Node v24.24.0, including 12 new tests covering Unicode chunk spans, exact tie ordering, replacement/deletion, snapshot round-trip/rollback, corrupt input, capacity, abort behavior and embedding model identity.
- **6/6 real-model integration tests** passed under the prior release's JavaScript offline transport guard, including all default modalities, optional Florence-2 captioning, native grammar and chat, loopback HTTP, and actual MiniLM retrieval with persisted source provenance.
- Separate CLI processes created a local index and queried it offline. The query "When do workers get paid?" returned the expected salary passage (document ID pay) with exact source start/end and score.
- No new npm runtime dependencies.

## Retrieval quality diagnostic

Hand-written synthetic English dataset: 32 documents, 32 queries, including 12 near-neighbor distractors. One expected document per query. Each document fits in one chunk. Both methods rank the same document text (not titles), using deterministic ties. BM25 baseline k1=1.2, b=.75, simple English stopword removal, no stemming. This is not a public/representative benchmark and is not a general accuracy estimate.

| Metric | MiniLM semantic | BM25 |
| --- | ---: | ---: |
| top-1 | 28/32 (87.5%) | 12/32 (37.5%) |
| top-3 | 32/32 (100%) | 16/32 (50%) |
| MRR | .9375 | .4778 |

The semantic failures: rail timetable confused with rail ticket changes; cache reuse confused with cache invalidation; authentication confused with lost-authenticator recovery; parking citation confused with parking facility. All four expected documents ranked second. Scores are cosine similarities, not probabilities. The diagnostic used two ONNX threads; cold index preparation took ~348 ms and mean warm query time across 32 requests was ~1.96 ms. These are single-host small-workload measurements. Exact raw rankings and timings: `bench/retrieval-quality-results.json` and fixtures. Reproduce with `BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:retrieval`.

## Storage and scalability diagnostic

Synthetic deterministic 384-dimensional vectors isolate exact-vector retrieval and persistence costs; they do not measure real model quality or model inference time. No dependencies were added. Tested 20 exact self-queries at every size; all matched. The pre-release numerical JSON array prototype is compared to the final little-endian float32 base64 JSON encoding.

| Chunks | Array prototype bytes | Final storage bytes | Final p50 query | Final p95 query |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 811,711 | 216,460 | .124 ms | .815 ms |
| 1,000 | 8,117,788 | 2,164,960 | .758 ms | 2.227 ms |
| 5,000 | 40,599,318 | 10,832,960 | 3.981 ms | 10.913 ms |

The 5,000-chunk snapshot is ~73.3% smaller. Final storage benchmark includes text and metadata; final 5,000-chunk save ~57 ms, load ~329 ms. Prior and final raw benchmark data are in `bench/retrieval-scale-json-array-baseline.json` and `bench/retrieval-scale-results.json`. These are single-run timings; no claim that query speed improved with the serialization change. Exact search is linear with full sort, not ANN; limits target small local indexes.

## Remaining limits

Only Linux x64/Node 24.24.0 was exercised in this environment. No npm names checked or packages published. OS-level network isolation remains unverified; the tested JS guard blocks nonlocal JS transport but is not an OS sandbox. v0.8 asset audit verified 58/65 pinned assets after workspace cleanup; the seven files for medium Qwen and M2M100 were not needed in this run. They were checked in v0.7. Previous model quality, installation and packaging experiments are historical and not new claims. Source chunking is character-based, not token-aware; long documents may be truncated by the embedding model. No claim of universal multilingual retrieval or factual answer generation. Local index stores plaintext document excerpts and vector metadata; do not expose it to untrusted callers.

## Independent installation checks

All three final v0.9 npm tarballs were independently installed outside the development package tree and passed their TypeScript and real inference smoke tests. Full and tasks editions indexed documents, saved and reopened the index, and retrieved the expected payroll passage. Text-only edition deliberately rejected the unavailable built-in embedding runtime without downloading anything. Full/text generation returned Paris. Task-only typings again passed without skipLibCheck; vendor declarations in full/text used skipLibCheck. See `bench/package-install-results.json` and `bench/validation-v09-consumers.log`.
