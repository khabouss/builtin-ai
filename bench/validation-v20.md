# local-ai v0.20.0 — validation

## Milestone: opt-in domain-specific zero-shot classification

Restored v0.19.0, SHA-256 99db30ceb96b67478f082d796772ac375005ad739793a3ffb882b007c71e7837. Baseline fresh install and regression suite: 87/87. New exported ClassificationOptions extends TaskOptions with hypothesisTemplate. CLI accepts --hypothesis-template. It passes the caller's string as the underlying pinned Transformers.js zero-shot pipeline hypothesis_template parameter; exactly one {} placeholder, nonblank context and at most 512 characters. Default calls send the same parameters as before, and explicit model/dtype/revision/trust settings remain intact. No implicit model or label changes. Both full and task-only declarations expose the option. Final regression 88/88, including new custom-backend forwarding and invalid-template rejection cases. Prior validation archived under bench/validation-v19.md.

## Public independent classification evaluation

AG News test CSV from https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv (mirror, not original publisher, fixed byte hash 521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699, 1,857,427 bytes, 7,600 rows, 1,900 per label). Initial guessed original repository path returned 404; used mirror instead. Sample frozen before inference: independently select 10 per class by ascending SHA256 of local-ai-agnews-v1:<zero-based index>, sorted by index. Manifest saves IDs, labels and input hashes but not copyrighted article text. Title and description separated by newline. No tuning after evaluation, not a contamination-free or full benchmark.

Same verified Xenova/nli-deberta-v3-xsmall q8 (revision 2a4f614a701367a02d51389039afc998faeda637, ONNX SHA-256 3fac2500c45c75af42c7711de0d1b93d59577456100208be0dc1f9e8811946b6). Compare default native hypothesis "This example is {}." to explicit "This news article is about {}." with the same four labels world, sports, business, science and technology. One warmup, one instance, alternating pair order, CPU 2 ONNX threads, offline true plus JS transport guard (not OS sandbox). All 80 attempts retained with raw ranked labels/scores, error and time. Python independently checks log/JSON agreement, sample coverage, scores and paired accuracy.

| Mode | Correct | World | Sports | Business | Science/tech | Mean latency |
|---|---:|---:|---:|---:|---:|---:|
| Default | 21/40 | 6/10 | 9/10 | 6/10 | 0/10 | 94.22 ms |
| News template | 25/40 | 10/10 | 10/10 | 5/10 | 0/10 | 101.06 ms |

Both correct 19, default-only 2, news-only 6, neither 13. No runtime errors. Net +4 correct (10 percentage points) in this small balanced sample; not statistically established superiority, and both completely failed the science/technology class. News template worsened business by one and was approximately 7.3% slower in this single diagnostic. No default or model routing promotion. This adds a controllable task-specific option, not a universally better classifier. Native CLI separately classified a football example as sports (0.973 uncalibrated score). Linux x64, Node v24.24.0; no fresh macOS/Windows/ARM or GPU verification.

Reproduction from project root:
```sh
curl -L https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv -o /tmp/agnews.csv
python3 bench/prepare-agnews.py /tmp/agnews.csv
export BUILTIN_AI_CACHE_DIR="$PWD/.integration-cache"
node dist/cli.js pull --task classify
# Move existing agnews-v20.jsonl before rerun; script refuses to overwrite raw log.
node --import ./test/offline-guard.mjs bench/agnews.mjs
python3 bench/verify-agnews.py
```

## Release and consumer validation

All three npm tarballs have version 0.20.0; every packaged dist file matches the final compiled SDK byte-for-byte. Compressed tarball sizes: full 57,175 bytes, text 56,801 bytes, tasks 56,780 bytes. No model weights or node_modules inside any tarball. The first independent CPU-profile consumer run passed all three packages, including real classification with the new option on full/tasks, embeddings and retrieval on full/tasks, and Qwen generation/structured extraction/calculator tools on full/text, plus calculator CLI and typechecks on all profiles. The final tarballs were rebuilt to expose the named classification type from the full entrypoint; a second consumer run adds an explicit named-type import/use check for full/tasks. Both run logs are retained. Package dependencies are not bundled; installed footprint remains much larger than compressed SDK size. CPU install uses --ignore-scripts, --omit=optional and pinned platform-native dependencies; this is not a standard npm install or OS-level network-isolation test. Vision, speech, translation, and grounded QA real-model package probes were not enabled for this milestone. No npm publication or accounts used.

Second CPU package suite exit 0, including explicit ClassificationOptions imports. Final installed sizes and checks:

| Profile | Version | Installed bytes | TypeScript | Classification | Generation | Embedding/retrieval |
|---|---|---:|---|---|---|---|
| full | 0.20.0 | 575625698 | pass | sports | Paris | 384 / bank |
| text | 0.20.0 | 88167884 | pass | n/a | Paris | n/a / n/a |
| tasks | 0.20.0 | 489821802 | pass | sports | n/a | 384 / bank |
