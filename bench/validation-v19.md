# local-ai v0.19.0 — validation

## Milestone: explicit native generation CPU thread preference

Restored latest Library v0.18.0 (SHA-256 7853617b5d0703f30e5ae8aeb959caacce064d2c93d1991ae33ec33510d78fdb). Baseline fresh install and tests: 85/85. New option `generationThreads` and CLI `--generation-threads` accept integer 1–128, pass the preference to native llama.cpp context creation, and expose optional runtime context ideal/current thread counts on generation completion metadata. Separate from existing ONNX `threads`, so prior configurations and defaults are unchanged. Native runtime may normalize the preference or allocate fewer threads; snapshots do not prove the thread count across every token and this is not a global CPU cap. Custom backends are unchanged. No dependency/model/routing/privacy changes.

87/87 final regression tests, including new independent option boundaries and CLI invalid option/help. Full historical validation preserved under bench/validation-v18.md. Artifact version and compiled dist verified for all three editions.

## Native offline experiment
Verified Qwen2.5 0.5B Q4_K_M model SHA-256 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db. Linux x64, Node v24.24.0, AMD EPYC 9V74, 9 available logical CPUs, 10,451,402,752 bytes total memory. GPU disabled, offline true and JS transport guard (not OS network sandbox). Each setting had two sequential fresh SDK instances in mirrored order (1,4,2,default then default,2,4,1). One cold and five warm requests per instance. Same deterministic short factual prompt, context 512, maxTokens 12, temperature 0. Cold includes model verification and loading; warm includes context creation and SDK overhead. All 48 responses exactly Paris, 85 input/2 output tokens, finish reason stop. Independent Python checked JSON/log agreement, settings, answers, token counts and context snapshots. One premature verifier invocation at seven of eight groups failed the completeness assertion; completed report passed without rerunning inference.

| Requested | Observed completion threads | Median cold ms (n=2) | Median warm ms (n=10) | Warm range ms |
|---|---:|---:|---:|---:|
| 1 | 1 | 2324.39 | 771.61 | 745.17–928.45 |
| 2 | 2 | 1782.96 | 461.97 | 449.20–543.88 |
| 4 | 4 | 1585.87 | 278.69 | 266.05–300.42 |
| default | 4 | 1604.17 | 270.63 | 257.66–337.14 |

Explicit control worked on this host. Two threads were approximately 1.71x slower than default median warm latency; one thread approximately 2.85x slower. Four threads were similar to runtime default. This is a short prompt diagnostic, not a long-output throughput, CPU utilization, memory, quality, multi-tenant or platform-wide benchmark. No optimal default or CPU savings claimed. No fresh Windows/macOS/ARM verification.

Reproduce after install/build and explicit model preparation:
```sh
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --task embed
node --import ./test/offline-guard.mjs bench/generation-threads.mjs > bench/validation-v19-native.log
python3 bench/verify-generation-threads.py
npm test
npm pack --ignore-scripts --json
npm run pack:profiles
BUILTIN_AI_TEST_INSTALL_MODE=cpu npm run test:packages
```

## Fresh package consumers

All three independent v0.19.0 CPU-only Linux glibc x64 installs passed (exit 0), including strict declaration probes. Full/text verified native generation thread metadata ideal=1/current=1, Paris, measured small route, extraction count=3 and both calculator tool modes=351. Full/tasks verified normalized 384-dimensional embeddings and persistent retrieval top result bank. All verified pure calculator and empty-cache CLI. Installed bytes full 575,624,306, text 88,166,492, tasks 489,820,410 excluding model weights and symlinks. No size reduction claimed. Standard install, optional QA/vision and other platforms not repeated. Package sizes 56,751 / 56,373 / 56,353 bytes respectively; all compiled dist bytes matched. No npm publication or account use.
