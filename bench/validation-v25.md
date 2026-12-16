# local-ai v0.25.0 — validation

## Milestone: opt-in cross-language embeddings and persisted semantic retrieval

Restored highest-semver v0.24.0 from Library, SHA-256 e3e0681ea6184cfefaec8d42ab55327bb0c64e8bbc88a1a2ae793080040e77d2. Initial npm ci failed in dependency postinstall due to a proxy tunnel timeout (log retained); retry with ONNXRUNTIME_NODE_INSTALL=skip and --ignore-scripts succeeded. A first regression command overlapped with source edits and failed the new test against stale compiled exports; recorded separately, not counted as baseline. Rebuilt original v0.24.0 in a separate directory against the same dependencies: 95/95. Final v0.25.0 regression: 96/96.

- New explicit embeddingModels.multilingual points to Xenova/paraphrase-multilingual-MiniLM-L12-v2 q8, revision 2c4055b12046f11709e9df2c122e59ffbdc2f900. Six assets pinned by size and upstream Git blob hash or LFS SHA-256, verified on download. No trust bypass. No new runtime, dependency, model weight bundled, or default changes.
- Full/tasks SDK exposes multilingualEmbeddingId, which includes revision, quantization and mean-normalized pooling identity. createIndex/openIndex use the selected curated model; existing default IDs unchanged. Both models happen to have 384 dimensions, but persisted indexes reject opening with the other identity; rebuild from documents when changing model. Custom task backends retain their existing explicit caller-defined identity contract.
- CLI index/search/ask accepts the two pinned embedding model names via --task-model (default unchanged); other model IDs or --allow-unverified-model rejected. This flag chooses the retrieval model, not the QA model, which remains English-oriented.
- Direct embed, label ranker and example ranker may use the explicit model option. No automatic language detection, translation, classification auto-routing or claim of QA quality improvement.
- New unit test covers public exports, identity snapshot, mismatch rejection, missing offline files, unsupported task/dtype. Real-model CLI French retrieval, correct model identity, mismatched index and unknown-model rejection confirmed with JS offline guard.

## Independent bilingual sentence retrieval diagnostic

Data: public Helsinki-NLP/opus-100 test split, configs en-fr and ar-en via datasets-server rows endpoint (first 100 ordered rows in each 2,000-row split). Repository metadata observed HEAD 805090dc28bf78897da9641cdf08b61287580df9, but **rows endpoint is not revision-pinned**; raw JSON SHA-256 and each selected text's SHA-256 recorded in bench/multilingual-manifest.json. Data fixed before any inference. Excluded empty, >400-character or duplicate NFKC/casefold/whitespace-normalized texts on either side; no French exclusions and Arabic row 98 excluded. Exact one-to-one parallel sentence IDs used as ground truth; no claims about near duplicates, ambiguous translations, pretraining overlap, or broader retrieval tasks.

For each config and both directions: index all unique target sentences (one chunk each), persist, reopen using explicit matching identity and reject mismatched model, query all source sentences, collect complete rank permutation. Fresh process per model, CPU 2 threads, embedding batches of 8 for index building; warm model, single queries. Both models use identical corpora, expected targets and cosine ranking. All 796 queries completed; an independent Python audit recomputes recall@1, recall@5, MRR and checks full rank permutations and paired coverage. Raw ranking IDs and timings retained, no original dataset texts in release.

| Query → indexed language | Queries | Compact top-1 | Multilingual top-1 | Compact top-5 | Multilingual top-5 |
|---|---:|---:|---:|---:|---:|
| English → French | 100 | 54 | 93 | 73 | 97 |
| French → English | 100 | 58 | 93 | 72 | 96 |
| Arabic → English | 99 | 10 | 82 | 12 | 92 |
| English → Arabic | 99 | 9 | 86 | 15 | 95 |
| Total | 398 | 131 (32.91%) | 354 (88.94%) | 172 (43.22%) | 380 (95.48%) |

+56.03 percentage points micro recall@1 on this bounded bilingual pair-matching diagnostic. Not general search relevance, instruction-following, QA, or multilingual sentiment performance. Small nonrandom slice, only two language pairs, target corpora ~100 sentences. Model switching, long docs and low-memory platforms not benchmarked. Keep compact as default due to resource cost and backward compatibility.

| Resource | Compact | Multilingual |
|---|---:|---:|
| Verified assets | 23,685,047 B | 150,155,722 B |
| Initial warmup | 1062 ms | 2666 ms |
| Sampled process RSS | 248,209,408 B | 600,272,896 B |
| Mean query latency by direction | 2.75–7.89 ms | 5.56–15.90 ms |

One run each, order compact then multilingual, no randomized repeats; RSS sampled after queries, not true peak. Timing sensitive to host load. Multilingual assets ~6.34x larger, observed sampled RSS ~2.42x higher. See JSON reports and bench/validation-v25-verify.log.

## Reproduce

```sh
mkdir -p .integration-cache
for config in en-fr ar-en; do
  curl -fLsS "https://datasets-server.huggingface.co/rows?dataset=Helsinki-NLP%2Fopus-100&config=$config&split=test&offset=0&length=100" -o ".integration-cache/opus-$config.json"
done
python3 bench/prepare-multilingual.py # refuses drift after initial selection
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task embed
node dist/cli.js pull --task embed --task-model Xenova/paraphrase-multilingual-MiniLM-L12-v2
# Move existing raw/report files before rerun; harness refuses overwrite.
node --import ./test/offline-guard.mjs bench/multilingual-retrieval.mjs compact
node --import ./test/offline-guard.mjs bench/multilingual-retrieval.mjs multilingual
python3 bench/verify-multilingual.py
```

## Packaging and integration

Linux x64 Node v24.24.0. Verified compact/multilingual embedding, compact NLI and fast GGUF model downloads. All three npm tarballs validated version 0.25.0 and each compiled dist byte-for-byte: full 63,089 B; text 62,730 B; tasks 62,711 B. No publishing or account access. Previous validation retained at bench/validation-v24.md.

Native OS network namespace test passed with only loopback, no external routes, TCP before/after both ENETUNREACH. Real fast GGUF generation/extraction/offline routing, compact embedding, retrieval, rankers, NLI classification, missing cache rejection, and new multilingual Arabic-to-English retrieval, save/open and wrong-ID rejection. See bench/validation-v25-native.log.

Windows, macOS, ARM, GPU, vision, speech, translation, grounded QA, larger NLI, and standard optional-dependency consumer installs not rerun. This is not v1.0 or a global offline certification.

Independent CPU-mode npm consumers passed all 3 package installations and TypeScript compilation (skipLibCheck for full/text llama.cpp declarations). Full/tasks real French retrieval and 384-dimensional multilingual embeddings passed, wrong-ID open rejected; existing generation, extraction, calculator, rankers and compact classification/retrieval probes passed as applicable. Text edition existing omitted runtime rejection passed. Installed bytes excluding external weights: full 575,649,429, text 88,191,615, tasks 489,845,533. CPU mode explicitly pins native libraries and ignores lifecycle scripts, not default optional-dependency install. See bench/package-install-cpu-results.json and bench/validation-v25-cpu.log. CLI and OS namespace checks exited 0.

An initial attempt to retrieve MASSIVE via the dataset-server first-rows endpoint returned HTTP 404 before model inference; the benchmark was switched to bilingual OPUS-100 matching and fixed before running the models.
