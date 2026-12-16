# local-ai v0.23.0 — validation

## Milestone: reusable prepared semantic label ranker

Restored highest-semver v0.22.0 from Library after scratch workspace pruning, SHA256 da4cc59ecc2bb66c0e22cb0a98c3cdc562495bb0880ce455a22d1e6b3e0c16dc. Fresh npm ci and baseline 91/91 tests. Previous notes retained at bench/validation-v22.md. New prepareLabelRanker(labels, options) returns a frozen PreparedLabelRanker with rank(text, signal?) and rankBatch(texts, signal?). Labels are embedded once, copied and normalized into an in-memory closure; queries embed only their text(s). No hidden/global cache or extra model, no exposed label vectors. Snapshots label IDs, descriptions, model/dtype/revision/trust choices; each query has its own optional signal and does not inherit the preparation signal. Same engine's queue, offline policy and explicit overrides apply. Label and text limits unchanged; rejects nonfinite/zero/incompatible embeddings and queries after engine closure. Prepared ranker is optional and separate from existing joint rankLabels/rankLabelsBatch and classify; no route/default changes. Full/task-only type exports and SDK methods. Two new independent custom backend tests demonstrate one-time calls, option/input/vector mutation isolation, cancellation, invalid dimensions and close; final 93/93 regressions pass.

## Independent quality and efficiency test

AG News: 100 new balanced test cases excluding all 240 previously used indices, stable SHA256 index selection, exact prior descriptions held fixed; 7,600 row CSV mirror SHA256 521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699. TREC question-classification: full 500-case public SetFit/TREC-QC test split, six coarse labels at immutable commit 0a34640b3cac3affef6f0abdfb81e3d0ecffcf92, test.jsonl SHA256 fafc3f4576ccfb08a8d8e95a3a93041ebf61deaa8a020e26963617f171bdc6e6. Counts DESC 138, NUM 113, ENTY 94, LOC 81, HUM 65, ABBR 9; fixed caller-authored descriptions frozen before inference. Original university path returned 404 and a wrong dataset API path returned 401, both retained in bench/validation-v23-data.log. Used public pinned mirror instead. No training, no data text bundled; source indices, expected labels, text hashes and result rows retained. Neither dataset is certified contamination-free.

Four modes: joint single (old rankLabelsBatch with 1 text), joint 8, prepared single, prepared 8. Same pinned q8 MiniLM-L6-v2 model, CPU 2 ONNX threads, fresh process per mode/domain, JS offline transport guard. Model warmed once before preparation, separate one-query warmup. 2,400 recorded examples, zero errors; Python audited all JSONL/report equality, coverage, disjointness, scores and order, groups, summaries, paired counts and score differences. Timings exclude model load and query warmup; include label preparation separately in amortized result. One run per configuration; some concurrent build/test activity, sequential modes not fully randomized. Sampled RSS is not true peak. No guaranteed production throughput or memory claim.

| Domain | Method | Correct | Mean ms/example | Mean ms/example including preparation |
|---|---|---:|---:|---:|
| AG News | Joint single | 74/100 | 24.64 | 24.64 |
| AG News | Prepared single | 74/100 | 5.18 | 5.30 |
| AG News | Joint 8 | 74/100 | 11.30 | 11.30 |
| AG News | Prepared 8 | 75/100 | 8.70 | 8.82 |
| TREC | Joint single | 234/500 | 15.71 | 15.71 |
| TREC | Prepared single | 236/500 | 1.94 | 1.97 |
| TREC | Joint 8 | 239/500 | 3.51 | 3.51 |
| TREC | Prepared 8 | 233/500 | 1.47 | 1.51 |

With setup amortized over the measured workload, observed single-query speedups ~4.65x news and ~7.96x TREC; batch throughput ~1.28x and ~2.32x respectively. This is an optimization for repeated category sets only; one-off calls may not benefit. Prepared single and joint single matched top labels for 96/100 news and 463/500 TREC despite similar aggregate scores. Prepared single vs prepared batch matched 98/100 and 475/500; max score deltas 0.02849 and 0.03185. Fixed single-query repeat after an interleaved different query in each prepared process matched exactly (one repeat per process, not a guarantee). Batch differences remain; separate label preparation avoids recomputing descriptions but does not guarantee invariant model outputs across batch sizes. News prepared single was faster than prepared batch per example in this run; longer padding in heterogeneous batches is a possible contributor, not proven. TREC accuracy below 50% in every mode shows this is not a general question-type classifier; do not promote it automatically. Per-class scores and sampled RSS in logs, all negative outcomes preserved.

## Reproduction

```sh
mkdir -p .integration-cache
curl -L https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv -o .integration-cache/agnews.csv
curl -L https://huggingface.co/datasets/SetFit/TREC-QC/resolve/0a34640b3cac3affef6f0abdfb81e3d0ecffcf92/test.jsonl -o .integration-cache/trec-test.jsonl
python3 bench/prepare-prepared-ranker.py
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task embed
# Move existing JSONL first: runner refuses overwrite.
for spec in 'news joint-single' 'news prepared-single' 'news joint-batch' 'news prepared-batch' 'trec prepared-batch' 'trec joint-batch' 'trec prepared-single' 'trec joint-single'; do
 set -- $spec
 node --import ./test/offline-guard.mjs bench/prepared-ranker.mjs "$1" "$2"
done
python3 bench/verify-prepared-ranker.py
```

## Release validation

Linux x64 Node 24.24.0; no new macOS, Windows, ARM or GPU testing. Fast GGUF, embedding and compact NLI pulls verified. All three final tarballs version 0.23.0, compiled dist byte-for-byte verified, no weights or node_modules. No npm publication or accounts used.

Compressed artifact bytes: full 60,466, text 60,103, tasks 60,084. Independent CPU package consumer suite exited 0 for all three final tarballs; full/tasks explicitly imported PreparedLabelRanker and ran prepared queries sports/rail, ordinary semantic ranking sports/rail, compact NLI sports, 384-dimensional embeddings and bank retrieval. Full/text generated Paris, extracted count 3, calculator tools 351. Text-only correctly rejects prepareLabelRanker without ONNX runtime; all three compile strict TS (full/text skipLibCheck for upstream llama.cpp) and verified calculator CLI without model assets. Installed bytes full 575,638,922; text 88,181,108; tasks 489,835,026. CPU install recipe uses --ignore-scripts --omit=optional with explicit pinned native CPU/image dependencies. Standard install mode not separately tested. Larger classifier, vision, speech, translation and grounded QA probes not enabled.

Native OS-level offline acceptance exited 0. Distinct Linux network namespace, only loopback, no external routes, TCP ENETUNREACH before and after. Inference generated Paris, extracted count 3, embedded two 384-vectors, retrieved train, returned sports/rail from both joint and prepared ranker and classified sports, rejected empty offline GGUF cache. Cached-path coverage only, not all APIs/platforms.

Remaining: question-type and sentiment quality need better measured strategies. Prepared ranking does not universally improve accuracy; it is explicit reuse for fixed label workloads. Non-Linux and cross-platform verification remains outstanding before v1.0.
