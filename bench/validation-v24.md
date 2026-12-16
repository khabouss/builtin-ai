# local-ai v0.24.0 — validation

## Milestone: bounded local few-shot classification

Restored highest-semver v0.23.0 from Library after workspace maintenance, SHA256 748ba3ed43f977cb5323e4e76652a0ea5aea961ebd3b7fd8192a422272acdb14. Fresh npm ci and baseline 93/93 tests. Previous notes retained at bench/validation-v23.md.

New prepareExampleRanker(ExampleLabel[], TaskOptions) returns the existing immutable PreparedLabelRanker, with rank/rankBatch methods using the originating engine. It embeds each caller-provided labeled example in per-label batches, normalizes each vector, computes the equally weighted mean per category, normalizes centroids, then scores future inputs by signed cosine. No gradient training, model mutation, extra model weights, persistent example store or global cache. Validation before any inference: 2–32 distinct nonempty label IDs (max 256 chars), 1–16 nonempty examples per label (max 4096 chars), at most 128 total, no duplicate trimmed example text. Invalid/nonfinite/zero vector norms, incompatible dimensions, cancellation and closed engine rejected. Snapshots model/dtype/revision/trust and examples; query signal independent of preparation signal. Existing classify/rankLabels/prepareLabelRanker unchanged. Full/task-only type and runtime API, text-only correctly rejects absent ONNX runtime. Two new regression tests (prototype math with unequal vector norms, mutation isolation and options, invalid input, zero centroid and cancellation). Final 95/95 regressions passed.

## Evaluation: fixed train/test splits and three predetermined seeds

- TREC: full 500-case coarse-label public SetFit/TREC-QC test split (previously evaluated in v0.23, so not a new blind dataset), pinned commit 0a34640b3cac3affef6f0abdfb81e3d0ecffcf92. 5452 train rows. Train/test SHA256 2ccf359da160a8e461c4d85cc4b20aafe5defc3175489fc4f93e9ede20f0f215 / fafc3f4576ccfb08a8d8e95a3a93041ebf61deaa8a020e26963617f171bdc6e6.
- SST2: public TSV mirror, 6920 train rows and 1821 test rows, train/test SHA256 ec192f833a64da08f475488a77b0d0b47db47acd0f458bd18433fc793b569920 / 831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7. 200 test cases (100/class) chosen before inference, excluding all 200 earlier evaluated indices.

Eight examples per class selected from train by ascending SHA256(domain, predetermined seeds 1/2/3, index). Exclude all train texts whose whitespace-collapsed casefolded form appears in the entire test split; exclude duplicate normalized examples within each selection. No use of evaluation outputs to choose examples or seeds. No claim of absence of near duplicates or model pretraining contamination. Train/test indices, expected labels and hashes saved, not source texts. TREC 48 examples total per seed; SST2 16. Fixed earlier category descriptions retained for baseline. All modes fresh processes, offline JS guard, CPU 2 ONNX threads; q8 MiniLM for descriptions/few-shot, batches of 8; compact DeBERTa q8 NLI sentiment baseline single inputs with earlier hypothesis template. All 3,000 recorded test results, zero runtime errors. Independent Python checks manifest coverage, train selection hash disjointness against test cases, JSONL/report equality, accuracy, score bounds and sortedness, batch counts and latency totals. No post-evaluation tuning.

| Method | TREC correct /500 | SST2 correct /200 |
|---|---:|---:|
| Prepared descriptions | 233 (46.6%) | 130 (65.0%) |
| Few-shot seed 1 | 291 (58.2%) | 118 (59.0%) |
| Few-shot seed 2 | 286 (57.2%) | 117 (58.5%) |
| Few-shot seed 3 | 254 (50.8%) | 127 (63.5%) |
| Few-shot mean across seeds | 55.4% | 60.33% |
| Compact NLI | Not tested | 174 (87.0%) |

TREC all three seeds improved over descriptions; mean +8.8 percentage points (range 50.8–58.2%), still insufficient for reliable general question-type classification. SST2 all three seeds underperformed descriptions and NLI (mean -4.67 points vs descriptions). Example selection matters; no automatic routing/default promotion. Tests show an explicit local option for domains where labeled examples help; not a universal improvement.

Preparation warm model TREC 199–251 ms vs 24.2 ms descriptions; SST2 81–92 ms vs 8.36 ms. Amortized mean ms/example TREC 2.94–3.06 (few-shot) vs 2.29 description; SST2 5.31–6.68 vs 4.74 description and 32.71 NLI. Same 23,685,047 bytes embedding assets for description and few-shot, NLI 95,904,560 bytes. Single sequence of measurements, not randomized/repeated; process sampled RSS not true peak, no production timing guarantee. Full per-class results and timings in bench/validation-v24-verify.log.

## Reproduce

```sh
mkdir -p .integration-cache
for split in train test; do
 curl -L "https://huggingface.co/datasets/SetFit/TREC-QC/resolve/0a34640b3cac3affef6f0abdfb81e3d0ecffcf92/$split.jsonl" -o ".integration-cache/trec-$split.jsonl"
 curl -L "https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/$split.tsv" -o ".integration-cache/sst2-$split.tsv"
done
python3 bench/prepare-example-ranker.py
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task embed
node dist/cli.js pull --task classify
# Move existing corresponding JSONL before rerun: harness refuses overwrite.
for spec in 'trec description' 'trec seed1' 'trec seed2' 'trec seed3' 'sentiment seed3' 'sentiment seed2' 'sentiment seed1' 'sentiment description' 'sentiment nli'; do
 set -- $spec
 node --import ./test/offline-guard.mjs bench/example-ranker.mjs "$1" "$2"
done
python3 bench/verify-example-ranker.py
```

## Release checks

Linux x64 Node v24.24.0; Windows, macOS, ARM and GPU not tested. Fast GGUF, compact NLI and MiniLM model pulls verified and succeeded. All three npm tarballs version 0.24.0 and every compiled dist file byte-for-byte verified, compressed bytes full 61,735, text 61,369, tasks 61,350. No model weights or node_modules in artifacts. No publishing or account access.

Independent CPU-mode npm consumer installs passed for full, text and tasks, including strict TypeScript checks (skipLibCheck on llama.cpp editions), real generation/extraction in full/text, real embeddings/retrieval/compact classification and example ranking in full/tasks, and text-only unavailable-task rejection. Installed bytes excluding external weights: full 575,644,153; text 88,186,339; tasks 489,840,257. See bench/package-install-cpu-results.json and bench/validation-v24-cpu.log. CPU-mode uses pinned native packages, not the default optional-dependency installation path, which was not rerun. Vision, speech, translation, grounded QA and larger NLI integration were not rerun in this release.

Native offline check passed in a Linux network namespace with loopback only and no external routes. External socket probes returned ENETUNREACH before and after inference. Confirmed real GGUF generation, JSON extraction, actual offline fallback model IDs, MiniLM embeddings/retrieval, semantic/prepared/example ranking, compact NLI classification, and missing-cache rejection. See bench/validation-v24-native.log. This establishes the specific tested paths on this host, not a cross-platform guarantee.
