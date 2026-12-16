# local-ai v0.12.0 — validation

## Milestone: native offline acceptance and cache-aware default routing
- Restored the exact v0.11.0 Library archive (SHA-256 62d878b4a7ba11110481d2f14c8245b99869f0ca5e97d6fc84ce23ac65e5780c), rebuilt the pinned dependencies and confirmed all 57 baseline regressions.
- Fixed legacy auto generation in offline mode: if the RAM-selected 1.5B model is absent or fails cache integrity checks and the 0.5B model is verified, select the latter with reason offline-fallback. Explicit fast, balanced, quality and custom modelPath choices are not changed. No upward fallback, network fetch, or retry of failed inference is introduced. With neither cache available, ordinary preparation still rejects. The measured policy and ONNX routes are unchanged.
- Added two regression tests covering preferred/fallback model selection, actual dispatch, no upward fallback and explicit profile precedence.
- Added npm run test:offline-native, a Linux-only acceptance runner using a fresh user and network namespace created by unshare. It asserts different namespace identity, only loopback interface, absence of IPv4 routes and external IPv6 routes, and direct TCP denial (documentation-reserved IPv4 address) before and after real inference. It removes inherited proxy configuration and does not use the JavaScript offline transport guard. It fails rather than falling back to an unisolated test if the namespace cannot be created or verification fails.

## Native offline acceptance — observed
Node 24.24.0, Linux x64. Initial check used Qwen 0.5B and MiniLM; the final extended check also used verified classification and RoBERTa QA assets. Final test exited 0 with the following observations:
- Network namespace distinct from parent, only loopback, no IPv4 routes/no external IPv6 routes.
- TCP denied with ENETUNREACH before and after inference.
- Default legacy offline auto selected qwen2.5-0.5b with reason offline-fallback; actual onRoute events confirmed that model for both generation and extraction.
- Actual CPU text response: Paris. Native grammar extraction: {"count":3}.
- Actual MiniLM embedding batch: two distinct normalized 384-component vectors; semantic search returned train.
- Actual zero-shot classification selected sports; extractive QA returned 12:30 with exact source offsets and abstained for an unanswered cafeteria menu question.
- Empty GGUF cache rejected with the explicit offline error.
- Topology remained unchanged after inference. Raw report: bench/native-offline-results.json.

This demonstrates successful native inference for those workloads under a disconnected Linux network namespace, not that no network syscall was attempted. strace could not run because ptrace was denied by the execution environment. This is not a general sandbox against malicious plugins, UNIX-domain sockets, filesystem access, or privileged code; SDK offline mode itself is not an OS sandbox. No new claims about vision, speech, translation, summarization native offline execution, Windows/macOS, GPU, or general model quality.

## Reproduction
Install pinned dependencies. Set BUILTIN_AI_CACHE_DIR to an absolute cache path, then run:
```sh
node dist/cli.js pull --performance fast
node dist/cli.js pull --task embed
BUILTIN_AI_TEST_CACHE="$BUILTIN_AI_CACHE_DIR" npm run test:offline-native
```
For the expanded acceptance test, also prefetch qa and classify and set BUILTIN_AI_NATIVE_QA_TEST=1 BUILTIN_AI_NATIVE_CLASSIFY_TEST=1. Linux requires a working unshare and unprivileged user/network namespaces; the test exits nonzero if unsupported. Existing historical measurements and broader integration evidence remain in bench/validation-v11.md and earlier reports.

## Regression and packaging verification
- 59/59 regression tests passed in the final build (previous baseline 57/57).
- Six real-model integration tests passed, zero failed, three skipped in the standard cached suite; the loopback HTTP integration was then run separately and passed. Total distinct integrations: 7 passed, 2 not rerun (multimodal and actual 0.5B/1.5B switching; their historical v0.11 evidence remains intact).
- Pinned cache audit verified all assets required for these workloads: 15/69 ONNX assets (MiniLM, classification, QA), 1/2 GGUFs. Remaining models and speaker file were not prefetched here, not a claim of corruption.
- Independent npm installation checks for all three freshly generated tarballs passed strict consumer TypeScript and relevant inference (full/text: budget-constrained measured generation; full/tasks: embeddings and persistent retrieval). Native offline acceptance is separate from the package consumer JavaScript transport guard.
- Only Linux x64 / Node v24.24.0 executed. No publication, registry reservation, or cross-platform validation.
- A second independent consumer run with real QA enabled also passed all three installs/type checks; full and tasks returned the exact 12:30 cited answer. Both initial and final consumer logs are retained, with final report in bench/package-install-results.json.
