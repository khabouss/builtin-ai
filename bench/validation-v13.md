# local-ai v0.13.0 — validation

## Milestone: reduced Linux x64 CPU installation footprint
Restored the highest-semver Library archive, v0.12.0 (SHA-256 da53e9e6850c3b74c8e4d7d81a2b4bc1f0a163009699ecee45ecab79e19ac486), installed locked dependencies and passed all 59 baseline tests.

The source adds an explicit opt-in installation recipe for Linux glibc x64 using npm --omit=optional --ignore-scripts, retains the exact compatible prebuilt llama.cpp CPU binary and, for ONNX profiles, Sharp/libvips binaries. The recipe is tested against the lockfile and rejects unvalidated host combinations in the test helper. There is no default install change, model-routing change, SDK API change or new runtime dependency. No automatic optional package deletion or modification of an existing installation. GPU acceleration must remain disabled for the recipe.

## Measured same-host consumer installation sizes
Linux glibc x64, Node v24.24.0, npm 11.21.3. Three independent consumer projects per mode, each installed from its v0.13.0 npm tarball. Both modes use --ignore-scripts and ONNXRUNTIME_NODE_INSTALL=skip; CPU mode additionally uses --omit=optional and explicit native package pins. All compared core runtime versions match. Byte measurement sums directory and regular file stat sizes under node_modules (excluding symlinks); excludes npm cache and model weights. MB means 1,000,000 bytes.

| Edition | Standard bytes | CPU-only bytes | Saved bytes | Reduction |
|---|---:|---:|---:|---:|
| full | 1,230,930,443 | 575,600,101 | 655,330,342 | 53.2386% |
| text | 743,475,406 | 88,145,112 | 655,330,294 | 88.1442% |
| tasks | 489,797,079 | 489,797,031 | 48 | negligible |

The standard full and text installs included linux-arm64, linux-armv7l, linux-x64, linux-x64-cuda, linux-x64-cuda-ext and linux-x64-vulkan packages. CPU installs retained only linux-x64 (34,656,297 bytes). Tasks includes no llama.cpp in either mode; ONNX remains large and further reduction is future work.

Logs and JSON: bench/validation-v13-standard.log, bench/validation-v13-cpu.log, bench/validation-v13-compare.log, bench/package-install-results.json, bench/package-install-cpu-results.json and bench/cpu-footprint-comparison.json.

## Verified functionality
- Final regression suite 61/61 passed, including two new recipe/lock tests; baseline 59/59.
- All six independent package consumers passed their appropriate API and TypeScript probes (strict; skipLibCheck on llama.cpp editions). Full and text in both modes ran real Qwen 0.5B inference, returned Paris, selected the measured small model, and performed native constrained extraction {"count":3}. Text-only unsupported embedding/index calls and HTTP discovery/error behavior passed.
- Full and tasks in both modes generated normalized 384-dimensional MiniLM embeddings, persisted/reloaded a semantic index and retrieved bank; extractive QA correctly returned 12:30. Real ViT-GPT2 caption generation from red.png ran successfully, but its observed caption in all four runs was "a red and white flag with a blue and white stripe". This is a semantic hallucination, not a vision-quality pass. The assertion is intentionally only a nonempty caption smoke test.
- Inference probes used the JS offline guard with cached verified model assets; npm install itself was not offline. Source integration: 3 passed, 1 skipped (two-model accuracy routing, medium GGUF not cached). Real QA source/abstention, retrieval/persistence/provenance and measured small-model routing passed.
- Separate source-level Linux network namespace acceptance exited 0, with a distinct network namespace, loopback only, no IPv4/external IPv6 routes, TCP denial ENETUNREACH before and after. Real Paris, native grammar extraction, normalized embedding batch, retrieval, offline fallback routing, QA exact source/abstention and empty-cache rejection passed. This was run using the standard source dependency tree, not the minimal consumer installation; no assertion about native network syscall attempts or complete privacy sandbox. Classification was not enabled in this run.
- Raw logs in bench/validation-v13-*.log and native-offline-results.json. Prior v0.12 evidence preserved as bench/validation-v12.md and versioned reports.

## Reproduction
See README CPU-only recipe. Install locked dependencies; populate an absolute BUILTIN_AI_TEST_CACHE with verified fast GGUF, embed, qa and describe assets. Build and pack full, text and tasks profiles. Then:
```sh
npm test
BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache" BUILTIN_AI_QA_TEST=1 BUILTIN_AI_TEST_VISION=1 npm run test:packages
BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache" BUILTIN_AI_QA_TEST=1 BUILTIN_AI_TEST_VISION=1 BUILTIN_AI_TEST_INSTALL_MODE=cpu npm run test:packages
node scripts/compare-cpu-footprint.mjs
BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache" BUILTIN_AI_NATIVE_QA_TEST=1 npm run test:offline-native
```

## Limitations and release decision
Only this Linux glibc x64 host and Node/npm combination were measured. No macOS, Windows, musl, ARM, GPU, complete multimodal quality, throughput or inference RAM claims. No new independent quality benchmark or medium-model routing validation this run. Direct package pins must stay compatible with the core runtime versions, and ordinary later installs can restore optional dependencies. --ignore-scripts affects other dependencies as well; use the opt-in recipe only in appropriate dedicated consumer projects. Default npm behavior remains unchanged. Weights and node_modules are excluded from release; no npm publication. Preview milestone, not v1.0.
