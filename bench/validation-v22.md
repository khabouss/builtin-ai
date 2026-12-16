# local-ai v0.22.0 — validation

## Milestone: semantic label ranking with existing embedding model

Restored the highest-semver v0.21.0 release after workspace maintenance, SHA256 7be90389c5f63ec4bf6531904d55a2cab884185c2d85c4cefaebd39da8bca94d. Fresh npm ci (ONNXRUNTIME_NODE_INSTALL=skip) and baseline 89/89 regression tests. Previous validation retained at bench/validation-v21.md.

New SDK methods rankLabels(text, labels, options) and rankLabelsBatch(texts, labels, options): caller-provided label/description objects, signed cosine similarity, stable tie order, a single embedding batch per call. Up to 16 texts and 32 unique labels; nonblank inputs and bounded text/label lengths. Vectors checked for finite values, compatible dimensions and nonzero norms. Explicit embedding model/dtype/revision/trust, signal and offline policy are preserved through embedBatch. No classifier download or additional runtime when using the existing embedding model. Existing classify method and routing unchanged; this is a separate SDK API (no new CLI command). Both full and task-only entrypoints export the new types. Text-only retains full shape and rejects unavailable ONNX runtime. New custom-backend tests exercise one-call batch, signed cosine, stable ties, invalid inputs/vectors, abort, closed engine and model overrides. Final 91/91 regression tests passed.

## Independent data evaluation

Two public test mirrors already used in earlier releases, but all indices previously evaluated were excluded. Both input files refetched and SHA256 verified before use. AG News CSV (7,600 rows, SHA256 521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699), 100 new balanced examples, 140 excluded; SST2 test TSV mirror (1,821 rows, SHA256 831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7), 100 new balanced examples, 100 excluded. Fixed SHA256 index selection and descriptions written before inference. Neither set is contamination-free or a full test corpus.

Compact q8 NLI baseline with prior templates (same as v0.21). New semantic ranker uses q8 MiniLM-L6-v2, already the embedding route, and caller-authored descriptions frozen before inference. This compares end-to-end methods, not model architectures alone: descriptions differ from NLI label strings. No tuning on these held-out cases. Semantic tested one text per call and batches of 8 (last batch 4). Fresh process per mode/domain, CPU 2 ONNX threads, one warmup, offline with JS transport guard. All 600 example results retained. No errors. The Python auditor checks source index coverage and disjointness, raw/reported row agreement, score bounds/sortedness, accuracy, elapsed-time totals, batch coverage, paired counts and top-label agreement.

| Dataset | Compact NLI | Semantic single | Semantic batch 8 |
|---|---:|---:|---:|
| AG News | 54/100 | 68/100 | 69/100 |
| SST2 sentiment | 87/100 | 71/100 | 72/100 |

| Resource diagnostic | NLI | Semantic single | Semantic batch 8 |
|---|---:|---:|---:|
| Total pinned model asset bytes | 95,904,560 | 23,685,047 | 23,685,047 |
| News mean ms/example | 92.87 | 24.98 | 13.50 |
| Sentiment mean ms/example | 26.36 | 7.55 | 3.52 |
| News sampled max RSS bytes | 667,377,664 | 211,902,464 | 262,815,744 |
| Sentiment sampled max RSS bytes | 683,573,248 | 182,145,024 | 190,291,968 |

Asset cost ~75.3% lower than compact NLI (or no new model storage if embedding already cached). News batch method improved by 15/100 on this sample; science/technology 10/25 vs 3/25 NLI, still weak. World 18/25 vs 20/25, sports 24/25 vs 22/25 and business 17/25 vs 9/25. Sentiment batch method lost 15/100; positive detection 28/50 vs 43/50. Therefore no automatic model routing or NLI default change. Semantic matching is optional, particularly useful for topic labels, not entailment. Batch rows shared label embeddings instead of repeating them separately; compare aggregate time divided by number of examples, not response latency for individual texts. Batch sizes changed top labels in 3/100 news and 7/100 sentiment cases; score differences up to 0.03412/0.04817. Quantized/padded batch inference can change results, so do not assume single and batch equivalence. No cause established. Timing/RSS are single-run diagnostics, sampled RSS is not exact peak and initial NLI run overlapped build/tests; no production speed or RAM guarantee.

## Reproduce

```sh
mkdir -p .integration-cache
curl -L https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv -o .integration-cache/agnews.csv
curl -L https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/test.tsv -o .integration-cache/sst2.tsv
python3 bench/prepare-label-ranking.py
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task classify
node dist/cli.js pull --task embed
# Archive existing benchmark JSONL first; harness refuses overwrite
for spec in 'news nli' 'news semantic' 'news semantic-batch' 'sentiment semantic-batch' 'sentiment semantic' 'sentiment nli'; do
 set -- $spec
 node --import ./test/offline-guard.mjs bench/label-ranking.mjs "$1" "$2"
done
python3 bench/verify-label-ranking.py
```

## Package and environment

Linux x64, Node 24.24.0. All model pulls (fast GGUF, embedding and compact NLI) succeeded and verified. All three tarballs are v0.22.0; dist byte-for-byte verified, compressed sizes full 59,426, text 59,062, tasks 59,044 bytes. No weights or node_modules bundled. No publishing or account use. MacOS, Windows, ARM and GPU were not tested here.

Independent CPU-profile package consumer suite exited 0 for all three final tarballs. All version 0.22.0 and TypeScript imports passed (full/text use skipLibCheck for upstream llama.cpp declarations as before). Full/tasks both returned sports/rail for the two semantic queries, compact NLI sports, 384-dimensional embedding and bank retrieval. Full/text generated Paris, extracted count 3, calculator tools returned 351; text-only rejected rankLabels with runtime unavailable. All profiles ran calculator CLI without model assets. Installed bytes full 575,634,495, text 88,176,681, tasks 489,830,599 (model weights excluded); CPU install recipe --ignore-scripts, --omit=optional, explicit pinned platform native dependencies. Standard install mode not separately tested, larger NLI model/vision/speech/translation/grounded QA probes not enabled this release.

OS-level native offline acceptance exited 0 in distinct Linux network namespace, only loopback with no external routes. Negative TCP probe ENETUNREACH before/after; generated Paris, extracted count 3, embedded to 384 dimensions, retrieved train, ranked sports/rail and classified sports; empty offline GGUF cache rejected. This exercises locally cached paths in real network isolation, not every API/platform. Logs bench/validation-v22-native.log and bench/native-offline-results.json.

Next: consider independently measured label strategies and multilingual topics, fixed-batch reproducibility, and non-Linux acceptance. Stable v1.0 is not yet justified.
