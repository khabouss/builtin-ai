# Changelog

## Unreleased

### Fixed
- `generate()` and `extract()` silently dropped the `system` prompt whenever a `history` was passed with it: the history replaced the session's system prompt, while the context-size check still counted it. The system prompt is now kept, unless the history carries its own system message (which still takes precedence). `chat()` was not affected.

## 1.1.4

### Fixed
- A stalled download now stops reading cleanly, so every byte already received is kept for the resume. Previously the last buffered bytes could be dropped (seen on Windows), and were downloaded again.

## 1.1.3

### Documentation
- README build badges now show the real status: CI (Linux, Windows) and macOS separately.

## 1.1.2

### Documentation
- Rewrote the README introduction: what it does, where it works well and where it doesn't, measured timings, and a comparison with cloud APIs and local model servers.
- Troubleshooting for install timeouts on slow connections.

## 1.1.1

### Fixed
- Generative translation puts the instruction in the user turn; with the default 0.5B model, long or repetitive passages often came back untranslated (8/15 → 11/15 in our check; the 1.5B `quality` model translated 15/15).
- Long translations no longer stop mid-sentence: each part may use about one output token per source character.
- `summarize`, `translate` and `extract` default to `temperature: 0`, so the same input gives the same output. Pass `temperature` to override.
- Invalid `maxTokens`/`temperature`/`grammar` now throw `InvalidInputError`, and calls after `close()` throw a `BuiltinAIError` with code `BUILTIN_AI_CLOSED`.

## 1.1.0

### Added
- `builtin-ai chat`: interactive multi-turn chat in the terminal (`/reset`, `/exit`, Ctrl+C stops an answer). Old turns are dropped automatically when the conversation outgrows the context.
- Long documents: generative `summarize` summarizes in parts when the text does not fit the context, then combines the part summaries; specialized `summarize` does the same beyond ~3,000 characters.
- Long translations are translated in paragraph/sentence groups, so neither the model's input limit nor `maxTokens` truncates them (`maxTokens` applies per group).
- Interactive scripts show first-run download progress on stderr when no progress callback is set (only on a TTY; `quiet: true` disables it).

### Fixed
- The context check now counts the exact tokens the chat template produces. The previous estimate could undercount, letting the runtime silently drop input near the limit.
- Server: `/v1/embeddings` accepts `encoding_format: "base64"`, which the official OpenAI SDKs request by default, so `client.embeddings.create()` works.
- Tests: Windows path handling in two tests (CI).

## 1.0.0

First release on npm as `builtin-ai` (developed as the `local-ai` preview). Everything from 0.27.0 below, plus:
- Renamed: package and CLI `builtin-ai`, class `BuiltinAI`, errors `BuiltinAIError` etc., error codes `BUILTIN_AI_*`, environment variables `BUILTIN_AI_*`, cache `~/.cache/builtin-ai`.

## 0.27.0 (preview, unreleased)

### Breaking
- **Default model:** `performance: 'auto'` (the default) now uses Qwen 2.5 0.5B instead of 1.5B when RAM allows. Use `'quality'`, or `'balanced'` for the old RAM-based choice.
- **Cache location:** the default cache moved from `~/.cache/local-ai` to a dedicated folder.
- **Memory:** models stay loaded between calls (the chat model plus up to four ONNX models). Set `lowMemory: true` for the previous one-model-at-a-time behavior.
- **Context:** a prompt plus `maxTokens` that does not fit `contextSize` throws `ContextOverflowError` instead of being silently truncated. An explicit `contextSize` above 131072 or above the model's trained context throws.
- **Stricter input:** empty or non-string text, unknown OpenAI-style option names (`max_tokens`, `top_p`, …), URLs or missing files for `describe`/`transcribe`, unknown translation languages, specialized `translate` without `from`, and `chat()` with both a system message and `options.system` now throw `InvalidInputError` before any model work.
- **QA:** the default `minAnswerMargin` is 1 (was 3); a quote that repeats in a chunk cites its first occurrence instead of abstaining.
- **Server:** any `model` name is accepted and echoed back; requests during the startup model download may get `503` with `retry-after`.

### Added
- `prefetch()`, `lowMemory`, sampling options (`topP`, `seed`, `stop`, `frequencyPenalty`, `presencePenalty`, `json`), and `BuiltinAIError`/`InvalidInputError`/`ContextOverflowError`/`ModelNotCachedError` with stable codes.
- Resumable downloads (HTTP Range), a 60 s inactivity timeout instead of a 30-minute whole-file deadline, a cross-process download lock, and cleanup of abandoned temporary files.
- Server: background model prefetch, `response_format`, `stream_options.include_usage`, text-part message content, `stop`/`top_p`/`seed`/penalties, opt-in CORS (`allowedOrigins`, CLI `--allow-origin`), specific 400/503 errors and stderr logging.
- CLI: `--version`, typo suggestions, missing-input guidance, `--low-memory`, `--json` for `verify`, a note when output hits `--max-tokens`.
- `speak()` splits long text into sentence chunks (SpeechT5 previously dropped everything after ~600 characters).

### Fixed
- Mixing tasks (for example embed → generate) no longer reloads models on every switch (about 5× faster in the RAG loop).
- The llama context is reused across calls instead of recreated per request.
- `summarize('')` with the specialized model no longer invents text; `describe()` no longer downloads a model before failing on a bad path.
- Transformers.js warnings no longer print in user applications.
