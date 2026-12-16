# local-ai v0.21.0 — validation

## Milestone: verified classification alternatives, comparative evidence

Reused the v0.20.0 workspace after confirming that its saved ZIP is the highest semver in Library, SHA256 41a52f7471e24a64a1015a6a43e4e7494874e565353e8bab3fab6b64b3ddd22c. Baseline 88/88 tests; final 89/89. Prior validation retained at bench/validation-v20.md. Exported frozen classificationModels catalog (compact and larger) in full and tasks-only SDKs. Added the q8 Xenova/nli-deberta-v3-small model with immutable Hugging Face revision 6bc2a55c7c0f7e2bc68de60bb248e523e2612abb, upstream Git blob IDs for configs/tokenizer and LFS SHA-256 4edae6adf6ef735d3983a052113e8a235da2e9ac6a6cadf33f3fc088117e6051 for ONNX. SDK downloaded and successfully verified all four assets; a separate offline preparation of both models was also verified. No automatic default or selection policy change; the larger option costs more storage and was less accurate overall on both sampled tasks. Users can explicitly select it; opts into the verified cache, no trust bypass. Existing model, dtype, revision, trust flags preserved. New regression checks both public export paths, default ID, immutability, manifest, missing offline asset rejection, unsupported dtype trust requirement, and explicit override forwarding.

Initial CLI pull used --model instead of --task-model, so it only verified the existing compact model; corrected flag and repeated once, both logs kept. No model weights or source datasets bundled.

## Comparative public-dataset evaluation

Frozen before inference: AG News 100 articles (25/class), excludes every index in the v0.20 40-example sample, deterministic SHA256 index ordering, same source CSV as v0.20 (SHA256 521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699). The template chosen in v0.20 is held fixed across both models: "This news article is about {}." This is a disjoint sample of the same public test set, not a contamination-free evaluation.

Second domain: SST2 sentiment test TSV mirror https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/test.tsv (SHA256 831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7, 1821 rows, 912 negative/909 positive); frozen 50/class by index hashing before inference. Not the official GLUE test leaderboard. Same template for both models, "The sentiment expressed in this review is {}." Source text not retained in release, manifests list original index, label and input hash.

Both models pinned q8, CPU 2 ONNX threads, offline with JS transport guard. Fresh process per model/domain, one warm-up each, 100 attempts each; all 400 result rows retained, no inference errors. Model order compact then larger for news, reversed for sentiment. Separate independent Python auditor checks manifested coverage, no old AG News overlap, JSONL/report equality, label set, scores, sortedness, summary and paired counts. No template or sample changes after inference.

| Model | Asset bytes | AG News accuracy | SST2 accuracy | AG News mean ms | SST2 mean ms |
|---|---:|---:|---:|---:|---:|
| Compact | 95,904,560 | 65/100 | 89/100 | 123.23 | 47.79 |
| Larger | 181,098,615 | 62/100 | 77/100 | 106.90 | 53.66 |

AG News per class compact/larger: world 20/8, sports 23/24, business 17/23, science/technology 5/7 (each /25). Paired both correct 46, compact-only 19, larger-only 16, neither 19. SST2 negative 47/43, positive 42/34 (each /50); paired both correct 74, compact-only 15, larger-only 3, neither 8. Larger improves news business and science/tech slightly but degrades world classification and sentiment. Results support retaining compact as default, not a universal quality ranking. The larger option is explicitly available for domain-specific testing, not presented as an upgrade. Single-session mean times and sampled process RSS (logs) are diagnostics, not robust timing or peak RSS comparisons; background downloads/package tests overlapped some measurements and loads were not randomized. Neither model is generally reliable for science/tech on this label formulation. Scores are uncalibrated.

## Reproduce evaluations

From project root, after npm ci and npm run build:
```sh
curl -L https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv -o /tmp/agnews.csv
curl -L https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/test.tsv -o /tmp/sst2.tsv
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task classify
node dist/cli.js pull --task classify --task-model Xenova/nli-deberta-v3-small
python3 bench/prepare-agnews-holdout.py /tmp/agnews.csv
python3 bench/prepare-sst2.py /tmp/sst2.tsv
# Move existing corresponding JSONL files before rerun; script refuses overwrite.
node --import ./test/offline-guard.mjs bench/agnews-holdout.mjs compact
node --import ./test/offline-guard.mjs bench/agnews-holdout.mjs larger
node --import ./test/offline-guard.mjs bench/agnews-holdout.mjs larger sst2
node --import ./test/offline-guard.mjs bench/agnews-holdout.mjs compact sst2
python3 bench/verify-agnews-holdout.py
python3 bench/verify-agnews-holdout.py sst2
```

## Release validation
Linux x64 Node v24.24.0 only; no fresh macOS, Windows, ARM or GPU tests. Compressed npm artifacts full 57,819 bytes, text 57,452 bytes, tasks 57,431 bytes. All package version numbers and every dist byte verified against final build, no node_modules or weights. No publish or account access. Package suite uses CPU install recipe (--ignore-scripts, --omit=optional and pinned native CPU/image packages); package install size excludes model cache and is not inference memory.

CPU package independent installs from all three final tarballs exited 0. Full/tasks explicitly prepped verified larger model and classified football as sports with both models; embedded to 384 dimensions and retrieved bank document. Full/text generated Paris, structured extraction count 3, calculator tool results 351 (constrained and unconstrained). All three checked CLI calculator from an empty model cache and TypeScript imports; full/text use skipLibCheck for llama.cpp declarations as before. Installed bytes: full 575,628,316, text 88,170,502, tasks 489,824,420. Vision, speech, translation, and grounded-QA real-model package probes not enabled in this run. Standard npm install mode not repeated.

Native offline acceptance exited 0 with OS network namespace (not JS guard): distinct namespace, only loopback, no IPv4 or external IPv6 routes, direct probe ENETUNREACH before and after inference. Generated Paris, extracted {count:3}, two 384-dimensional embeddings, correct retrieval train, both compact and larger classifiers returned sports, and empty offline GGUF cache rejected. This validates those exercised paths with cached models on this Linux host, not the entire SDK on all platforms. QA flag not enabled. See bench/native-offline-results.json and bench/validation-v21-native.log.

The larger candidate did not earn default promotion. Remaining priorities include independent evaluation of alternative architectures/label strategies for news, broader multilingual classification, inference memory and latency profiling under isolated conditions, and actual non-Linux acceptance tests.
