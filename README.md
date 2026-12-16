# builtin-ai

**AI as a dependency, not a service.**

`npm install builtin-ai` and your Node.js app can chat, extract JSON, search your documents, answer questions about them, classify, translate, transcribe speech, talk back and caption images, all on the CPU, inside your own process. No API key, no per-token bill, and your data never leaves the machine.

[![npm](https://img.shields.io/npm/v/builtin-ai)](https://www.npmjs.com/package/builtin-ai)
[![CI](https://github.com/khabouss/builtin-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/khabouss/builtin-ai/actions/workflows/ci.yml)
[![macOS](https://github.com/khabouss/builtin-ai/actions/workflows/macos.yml/badge.svg)](https://github.com/khabouss/builtin-ai/actions/workflows/macos.yml)
[![license](https://img.shields.io/npm/l/builtin-ai)](LICENSE)
[![node](https://img.shields.io/node/v/builtin-ai)](https://nodejs.org)

```ts
import { BuiltinAI } from 'builtin-ai'

const ai = new BuiltinAI()

await ai.generate('Write a friendly one-line welcome message.')
await ai.extract('Order 3 blue shirts for Alice', {
  type: 'object',
  properties: { customer: { type: 'string' }, quantity: { type: 'integer' }, color: { type: 'string' } },
  required: ['customer', 'quantity', 'color']
} as const)                          // → { customer: 'Alice', quantity: 3, color: 'blue' }, typed from the schema

const docs = ai.createIndex()
await docs.upsert([{ id: 'leave', text: 'Full-time staff get 25 days of paid vacation per year.' }])
await ai.ask(docs, 'How many vacation days do I get?')   // → answer '25', cited to document 'leave' with character offsets

await ai.transcribe('./memo.wav')
await ai.close()
```

## Why builtin-ai

- **Private by design.** Prompts, documents and audio are processed in your process. Nothing is uploaded, there's no telemetry, and it works offline once the models are cached.
- **No infrastructure.** No Python, Docker, GPU, daemon or separate server, just an npm dependency.
- **No running costs.** Pay once in disk space and CPU time instead of per request.
- **One API for 10 jobs.** Chat, structured output, embeddings and semantic search, grounded Q&A, classification, summaries, translation, speech-to-text, text-to-speech and image captions. Each task uses a model sized for it, so you don't run a large language model where a small task model will do.
- **Drop-in OpenAI server.** `builtin-ai serve`, then point any OpenAI client at `http://127.0.0.1:11435/v1`. It works with the official `openai` SDK for chat, streaming, JSON schema output and embeddings.
- **Correct output, not just plausible output.**
  - `extract` constrains generation with a grammar, then validates the result against your JSON schema.
  - `ask` only returns answers that appear word for word in your documents, or says there isn't enough evidence.
  - The calculator does exact arithmetic instead of trusting the model with numbers.
- **Built for real apps.** Streaming, abort signals, a bounded queue, typed errors raised before any download, resumable hash-verified model downloads, and TypeScript types inferred from your schemas.

## What it's good at, and what it isn't

The models are small so they can run on an ordinary CPU. That's the trade-off, so here's where it lands:

| Works well | Use something bigger for |
| --- | --- |
| Pulling structured data out of text (names, quantities, dates) into validated JSON | Hard multi-step reasoning, math word problems, writing complex code |
| Semantic search and quoting answers from your own documents | Long, polished creative writing |
| Sorting text into categories, routing tickets, tagging | Translating long or nuanced text with the default small model (use `performance: 'quality'` or a dedicated pair) |
| Short summaries, short translations, chat assistants for simple tasks | Serving many users at once: one engine runs one request at a time |
| Transcribing clear speech, reading text aloud, simple image captions | Detailed image understanding or noisy, multi-speaker audio |
| Prototypes, offline and edge apps, privacy-sensitive data | Anything where a wrong answer is costly and nobody checks it |

Use the default 0.5B chat model for speed, or `performance: 'quality'` (1.5B) for better answers at about twice the memory.

## Real numbers

Measured on a 20-core x64 Linux machine, CPU only, models already downloaded, default settings:

| Task | Time |
| --- | ---: |
| Short answer (`generate`, 8 tokens) | ~0.3 s |
| Embed a sentence | ~2 ms |
| Answer a question from your documents (`ask`) | ~90 ms |
| Search, then generate an answer (RAG round trip) | ~0.5 s |
| Zero-shot classification | ~0.16 s |
| Transcribe 4.4 s of speech | ~1.3 s |
| Speak a sentence (4 s of audio) | ~4 s |

First-time costs, paid once:
- The install is about **1.2 GB** of `node_modules` (llama.cpp and ONNX runtimes, including optional GPU binaries; see the [CPU-only recipe](#cpu-only-installation-recipe-linux-glibc-x64-preview) for a smaller install).
- The chat model is a **491 MB** download; the other models are listed [below](#what-each-feature-downloads).

Your hardware will give different numbers; the repository's `npm run bench` measures your own.

## How it compares

| | builtin-ai | Cloud AI API | Local model server (Ollama and similar) |
| --- | --- | --- | --- |
| Setup | `npm install` | API key and billing | Install and run a separate service |
| Data leaves your machine | No | Yes | No |
| Works offline | Yes | No | Yes |
| Cost per request | None | Per token | None |
| Model size and quality | Small, CPU-friendly | Largest | Your choice, up to large models on a GPU |
| Beyond chat (speech, search, QA, captions) | Built in, one API | Separate endpoints | Chat, embeddings and some vision models |

If you need the biggest models or GPU throughput, a model server or a cloud API is the better tool. builtin-ai is for when you want AI features to ship inside your app like any other library.

## Quick start

Requires Node.js 22.18+. The test suite runs on Linux, macOS and Windows in CI; real-model testing so far has been on Linux x64, so please report problems on other platforms.

```sh
npm install builtin-ai
npx builtin-ai pull                                    # ~0.5 GB chat model, resumable
npx builtin-ai generate "Explain gravity in one sentence."
npx builtin-ai chat                                    # interactive conversation
```

Tip: prefix the install with `ONNXRUNTIME_NODE_INSTALL=skip` to skip the optional CUDA download that onnxruntime would otherwise try to fetch.

```ts
import { BuiltinAI } from 'builtin-ai'

const ai = new BuiltinAI()
try {
  for await (const token of ai.stream('Explain gravity in one sentence.')) process.stdout.write(token)
} finally {
  await ai.close()
}
```

The first call to each feature downloads its model. Progress shows in interactive terminals; pass `quiet: true` to hide it. Downloads resume if interrupted and are verified against pinned SHA-256 hashes. Nothing is sent anywhere else.

To build from source: `ONNXRUNTIME_NODE_INSTALL=skip npm ci && npm run build && npm link`.

## What each feature downloads

| Feature | Model | Download |
| --- | --- | ---: |
| `generate`, `chat`, `stream`, `extract`, `call`, default `summarize`/`translate` | Qwen 2.5 0.5B Instruct (`fast`/`auto`) | 0.49 GB |
| same, with `performance: 'quality'` (or `balanced` with ≥ 3 GiB free RAM) | Qwen 2.5 1.5B Instruct | 1.12 GB |
| `embed`, semantic search, `rankLabels` | MiniLM-L6-v2 | 24 MB |
| `ask` (extractive QA) | RoBERTa SQuAD2 + MiniLM | 130 MB |
| `classify` | DeBERTa v3 xsmall NLI | 96 MB |
| `translate` with `from` (en→fr) | OPUS-MT en-fr | 300 MB |
| `translate` with `from` (other pairs) | M2M100 418M | 1.0 GB |
| `summarize` with `strategy: 'specialized'` | DistilBART CNN 6-6 | 300 MB |
| `describe` | ViT-GPT2 (Florence-2 opt-in: 337 MB) | 250 MB |
| `transcribe` | Whisper tiny | 80 MB |
| `speak` | SpeechT5 + HiFi-GAN | 600 MB |

Pre-download with `builtin-ai pull` (chat model) and `builtin-ai pull --task <task>`; check the cache with `builtin-ai verify`. Sizes are approximate.

## Defaults and limits

| Setting | Default | Change with |
| --- | --- | --- |
| Generated tokens | 256 (output stops silently; `onComplete` reports `finishReason: 'length'`) | `maxTokens` |
| Context window | 2048 tokens (clamped to the model's limit); prompt + `maxTokens` must fit, else `ContextOverflowError` | `contextSize` (≤ model limit) |
| Sampling | temperature 0.2 | `temperature`, `topP`, `seed`, `stop`, `frequencyPenalty`, `presencePenalty` |
| Loaded models | up to 4 ONNX models plus the chat model stay in memory | `lowMemory: true` keeps one |
| Queue | 1 active + 32 waiting requests | `maxPending` |
| QA answer margin | 1 (logit margin, not a probability) | `minAnswerMargin` |
| Server | 127.0.0.1:11435, 120 s deadline, 8 concurrent | `serve({...})` options |
| Cache | `~/.cache/builtin-ai` (or `$XDG_CACHE_HOME/builtin-ai`) | `cacheDir`, `BUILTIN_AI_CACHE_DIR` |

Errors you can catch: `InvalidInputError` (bad arguments, raised before any download), `ContextOverflowError`, `ModelNotCachedError` (offline and missing), `QueueFullError`, `RuntimeUnavailableError`. All but the last two extend `BuiltinAIError` and carry a stable `code`.

## Troubleshooting

- **Output is cut off.** Raise `maxTokens` (CLI `--max-tokens`); the CLI prints a note when the limit was hit.
- **Translation quality.** The default 0.5B model can leave hard passages untranslated; `performance: 'quality'` (1.5B, 1.1 GB) translated every sample in our checks, and `from` + `to` uses a dedicated translation model.
- **Long documents.** `summarize` and `translate` split long input automatically (summaries of parts are combined; translations are rejoined with the original paragraphs). For `generate`/`chat`, chunk the input yourself or raise `contextSize`.
- **`ContextOverflowError`.** The prompt plus `maxTokens` does not fit `contextSize`. Shorten or chunk the input, or raise `contextSize` (the Qwen models support up to 32768).
- **Server returns 503 "Model is still downloading".** On first start the server downloads models in the background; retry after the `retry-after` seconds. Run `builtin-ai pull` beforehand to avoid it.
- **Browser app gets 403.** Requests with an `Origin` header are rejected unless allowed: `builtin-ai serve --allow-origin http://localhost:5173` or `serve({ allowedOrigins: [...] })`.
- **Mixing tasks is slow or uses too much RAM.** Models stay loaded between calls by default (fast). Set `lowMemory: true` on small machines; alternating tasks then reloads models each switch.
- **`ModelNotCachedError` offline.** Run the suggested `builtin-ai pull` command once while online.
- **`node_modules` is 1.2 GB.** The default install includes CUDA, Vulkan and ARM llama.cpp binaries you may not need; on Linux x64 use the [CPU-only recipe](#cpu-only-installation-recipe-linux-glibc-x64-preview), or install `builtin-ai-text`/`builtin-ai-tasks` if you only need one runtime.
- **`npm install` fails with `EIDLETIMEOUT` or takes very long.** On slow connections the optional GPU binaries (~700 MB) can time out. Run the install again (finished packages are cached), or skip them with the [CPU-only recipe](#cpu-only-installation-recipe-linux-glibc-x64-preview).
- **npm warns that install scripts were skipped** (npm 11+). That is fine: prebuilt binaries are used and nothing needs to run at install time.
- **`npm audit` reports `tar`.** It comes from `node-llama-cpp → cmake-js`, used only when building llama.cpp from source, which this SDK disables offline and does not need with prebuilt binaries.
- **Downloads keep stalling.** A download aborts after 60 s without data and resumes from where it stopped on the next call.

## Smaller preview distributions

The all-in-one package still includes both runtimes. If your app only needs text generation or only specialized ONNX tasks, install the corresponding edition instead. These editions are built from this repository with `npm run pack:profiles` and are not published to npm yet.

| Package | Includes | Omits |
| --- | --- | --- |
| `builtin-ai` | All inference capabilities | Neither runtime |
| `builtin-ai-text` | Generate, chat, streaming, extraction, explicit functions, generative summaries/translation and chat HTTP API | Transformers.js / ONNX |
| `builtin-ai-tasks` | Embedding, semantic retrieval, extractive QA, classification, specialized summaries/translation, vision, transcription and TTS | node-llama-cpp |

```sh
npm install ./builtin-ai-text-1.0.0.tgz
# or (choose the relevant one)
npm install ./builtin-ai-tasks-1.0.0.tgz
```

```ts
import { BuiltinAI } from 'builtin-ai-tasks'
const ai = new BuiltinAI()
try {
  console.log(await ai.embed('hello'))
  console.log(await ai.translate('hello', { from: 'en', to: 'fr' }))
} finally {
  await ai.close()
}
```

Task-only summaries always use specialized inference; translation requires a source language. The task-only public TypeScript entry does not expose generation or need llama.cpp declarations. The text edition preserves the full SDK shape, but unsupported built-in ONNX requests reject with `RuntimeUnavailableError` before model downloads. The CLI commands are `builtin-ai-text` and `builtin-ai-tasks` respectively; the task edition CLI can also serve embeddings. Its SDK does not export the server subpath. Each installed package resolves its available runtimes based on installed modules; adding the omitted dependency yourself can enable internal routes, but the task-only public API remains deliberately narrow.

The three editions share the existing model cache. Package sizes are platform- and dependency-resolution-dependent; model weights are extra. Use `builtin-ai doctor` (or the edition-specific binary) to report module resolution, Node version, platform, and cache directory. It checks package presence, not native initialization or model quality.

## CPU-only installation recipe (Linux glibc x64 preview)

The standard llama.cpp dependency can install optional CUDA/Vulkan and other native binaries that CPU-only applications do not need. On **Linux x64 with glibc**, explicitly retain the pinned CPU binary, and for ONNX editions retain the pinned Sharp/libvips image dependencies. This is an opt-in installation mode, not a change to normal npm installs or GPU behavior.

In a dedicated npm consumer project, using the included tarballs:

```sh
# Full CPU inference SDK, including vision
npm install --omit=optional --ignore-scripts ./builtin-ai-1.0.0.tgz \
  @node-llama-cpp/linux-x64@3.22.4 sharp@0.35.6 \
  @img/sharp-linux-x64@0.35.6 @img/sharp-libvips-linux-x64@1.3.5

# Or text-only CPU generation
npm install --omit=optional --ignore-scripts ./builtin-ai-text-1.0.0.tgz \
  @node-llama-cpp/linux-x64@3.22.4
```

Keep GPU acceleration disabled (the SDK default). Do not omit optional dependencies without explicitly retaining compatible native CPU libraries. Do not use these commands on musl, ARM, macOS or Windows. They skip all package lifecycle scripts for this install; consider the implications for unrelated application dependencies and use a dedicated project. Subsequent ordinary npm installs can restore optional binaries, so retain the same install policy if maintaining this footprint. Models remain separate downloads; disk installation size is not inference RAM usage. The tasks-only edition does not include llama.cpp and does not benefit materially from omitting its optional GPU binaries.

To reproduce the controlled package comparison, prefetch the fast GGUF and embed model, then run the following after building all three package tarballs. For the extended probes, also prefetch qa and describe, then set BUILTIN_AI_QA_TEST=1 BUILTIN_AI_TEST_VISION=1.

```sh
BUILTIN_AI_TEST_CACHE=.integration-cache npm run test:packages
BUILTIN_AI_TEST_CACHE=.integration-cache BUILTIN_AI_TEST_INSTALL_MODE=cpu npm run test:packages
node scripts/compare-cpu-footprint.mjs
```

Both comparison modes skip package lifecycle scripts; the CPU mode explicitly omits optional packages and adds pinned native packages. The reports include installed byte counts and observed native package lists.

## SDK

```ts
import { BuiltinAI, encodeWav } from 'builtin-ai'
import { writeFile } from 'node:fs/promises'

const ai = new BuiltinAI({
  performance: 'auto', // auto = fast (0.5B) | balanced | quality (1.5B)
  // lowMemory: true,    // keep one model loaded; slower when mixing tasks
  // offline: true,      // prohibit model/voice downloads
  // maxPending: 32,  // waiting inference requests; 0 rejects when busy
  // threads: 2,       // optional ONNX CPU thread override
  // gpu: true,          // optional llama.cpp acceleration; ONNX remains CPU
  onDownloadProgress: ({ downloaded, total }) =>
    console.log(Math.round(downloaded / total * 100) + '%')
})

try {
  console.log(await ai.generate('Explain gravity simply.'))
  for await (const token of ai.stream('Write a poem.')) {
    process.stdout.write(token)
  }

  console.log(await ai.chat([
    { role: 'system', content: 'You are a concise assistant.' },
    { role: 'user', content: 'What is TypeScript?' }
  ]))

  // Dedicated ONNX models; no LLM is loaded for these tasks.
  const vector = await ai.embed('semantic search')
  const vectors = await ai.embedBatch(['first text', 'second text'])
  // Scores are relative among the labels you pass, not confidence. Check results on your own data.
  const labels = await ai.classify('Quarterly budget review', ['work', 'personal'])

  // Recommended: the chat model summarizes and translates more faithfully than the specialized models.
  const summary = await ai.summarize(document)
  const es = await ai.translate('Good morning', { to: 'Spanish' })
  // Specialized ONNX models: no LLM, but weaker (DistilBART can add facts; M2M100 is ~1 GB).
  const shortSummary = await ai.summarize(document, { strategy: 'specialized' })
  const fr = await ai.translate('Hello', { from: 'en', to: 'fr' })

  // Local file paths, never remote input URLs.
  const caption = await ai.describe('./image.jpg')
  const transcript = await ai.transcribe('./recording.wav')
  const speech = await ai.speak('Hello world.')
  await writeFile('speech.wav', encodeWav(speech.audio, speech.sampleRate))
} finally {
  await ai.close()
}
```

`document` in the example denotes your own text. `transcribe` accepts PCM16/float32 WAV or mono 16 kHz Float32Array; no FFmpeg is required for inference. `describe` accepts a local path or image bytes. SpeechT5 uses a cached public example speaker embedding by default; provide a local 512-element `Float32Array` via `speakerEmbeddings` to override it.

### Structured output

Native llama.cpp grammar constrains decoding; Ajv validates the resulting JSON. Invalid or truncated output raises an error. Supported schemas are the node-llama-cpp GBNF JSON-schema subset, not every JSON Schema feature.

```ts
const result = await ai.extract('Order 3 blue shirts.', {
  type: 'object',
  properties: {
    quantity: { type: 'integer' },
    color: { type: 'string' }
  },
  required: ['quantity', 'color'],
  additionalProperties: false
} as const)
```

### Exact local arithmetic

For a known mathematical expression, use the deterministic parser directly. No AI model, network, cache, or additional dependency is needed for calculation. Results are reduced rational strings, not floating-point approximations.

```ts
import { calculate } from 'builtin-ai'

calculate('0.1 + 0.2') // { exact: '3/10', numerator: '3', denominator: '10' }
calculate('9999999999999999 + 2').exact // '10000000000000001'
calculate('12.5 * (3 + 1)').exact // '50'
```

```sh
builtin-ai calculate "12.5 * (3 + 1)"
builtin-ai calculate -- "-2.5 * 4"  # -- for a leading minus
```

All three package editions expose the pure calculator; the full and text SDKs also expose an explicit, model-assisted tool:

```ts
import { BuiltinAI, createCalculatorTool } from 'builtin-ai'

const ai = new BuiltinAI({ performance: 'fast', offline: true })
try {
  const response = await ai.call('Calculate 27 * 13.', createCalculatorTool())
  console.log(response.arguments.expression, response.result)
} finally {
  await ai.close()
}
```

The caller explicitly selects the tool. The local model proposes an expression; the deterministic calculator executes only its restricted arithmetic grammar.

Opt into stricter native decoding (preview):

```ts
const response = await ai.call(
  'Calculate 27 * 13.',
  createCalculatorTool({ constrained: true }),
  { temperature: 0, maxTokens: 64 }
)
```

This constrains the built-in llama.cpp decoder to one JSON object with a syntactically structured arithmetic expression. Ajv schema validation and the same bounded exact calculator still run after decoding. Incomplete output, division by zero, excessive complexity, or wrong semantic translation remain possible. The default tool is unchanged. Custom inference backends receive the optional GBNF string but may not enforce it; schema and calculator validation remain mandatory. A trusted caller may also provide a GBNF string via `Tool.grammar` or `GenerateOptions.grammar`; this replaces the native schema-derived decoder grammar when given, not the post-generation validation in `extract` or `call`. Never construct a grammar from untrusted prompt text. The SDK limits the grammar string to 16,384 characters, not its computational complexity.

**A valid expression can still mean the wrong thing.** Inspect the generated expression or use a trusted expression whenever accuracy matters. No automatic routing or agent/tool selection is introduced.

Supported: ASCII integers, decimals (including .5), parentheses, unary +/-, binary + - * /; normal precedence and left associativity. No variables, function calls, code evaluation, exponents, percentages, implicit multiplication or units. Exact rational results may be fractions (not decimal approximations). Error class `CalculationError` has code `BUILTIN_AI_CALCULATION_ERROR`. Bounds: 1,024 characters, 256 tokens, 32 nested unary/parenthesis levels, 128 literal digits, 512 digits per reduced intermediate numerator/denominator. Division by zero and malformed or out-of-limit input reject.

The source benchmark compares direct model answers against explicit calculator calls on 16 frozen synthetic problems; it is not an independent natural-language benchmark. See `bench/calculator-v16/report.json`. Reproduce with a fresh output directory:

```sh
BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache" BUILTIN_AI_CALCULATOR_OUTPUT="$PWD/bench/calculator-reproduction" npm run bench:calculator
node scripts/verify-calculator-report.mjs bench/calculator-reproduction
```

### Explicit function calling

The caller chooses the one function to invoke. The model generates and validates arguments; it does not execute arbitrary code or select external tools. The handler is invoked once only after schema validation.

```ts
const response = await ai.call('Double the number 42', {
  name: 'double',
  description: 'Double a number',
  schema: {
    type: 'object', properties: { value: { type: 'number' } },
    required: ['value'], additionalProperties: false
  } as const,
  execute: ({ value }) => value * 2
})
console.log(response.result)
```

### Plugins and model overrides

```ts
ai.register('search-vector', async (input: string, engine) => engine.embed(input))
const result = await ai.run<number[]>('search-vector', 'query')
const custom = await ai.embed('hello', { model: 'Xenova/all-MiniLM-L6-v2', dtype: 'q8' })
// Prefetch without inference; verified built-in model only
await ai.prepareTask('translate', { from: 'en', to: 'fr' })
```

Plugins are explicitly registered trusted application code, not downloadable or sandboxed. `Backend` and `TaskBackend` interfaces enable custom engines or mocks.

## Measured generation routing (opt-in preview)

`new BuiltinAI({ routing: 'measured', routingGoal: 'accuracy' | 'latency' | 'memory' })` picks between the two built-in GGUF models using a small bundled calibration (8 prompts per task). Inspect the choice with `planGeneration()` or `onRoute`, or from the CLI with `builtin-ai route --routing measured`. How the calibration and the public-dataset diagnostics were produced is in [docs/benchmarks.md](docs/benchmarks.md).

## Grounded local question answering (preview)

Ask questions about documents, without a generative LLM. A pinned quantized SQuAD2 RoBERTa model extracts a span from retrieved chunks and compares it to the model's null-answer score.

```sh
builtin-ai pull --task embed
builtin-ai pull --task qa  # ~130 MB, cached once
builtin-ai --offline ask --file knowledge.json "When do employees get paid?"
```

```ts
const ai = new BuiltinAI({ offline: true })
try {
  const index = ai.createIndex()
  await index.upsert([{ id: 'payroll', text: 'Employees receive their salary on the 25th of each month.' }])
  const result = await ai.ask(index, 'When do employees receive their salary?')
  if (result.status === 'answered') {
    console.log(result.answer, result.sources[0])
  } else {
    console.log('Insufficient evidence:', result.reason)
  }
} finally {
  await ai.close()
}
```

Available in the full and tasks editions. A success contains one verbatim quote plus document ID, optional title, chunk ordinal, UTF-16 source offsets, cosine retrieval score and answer margin. Any decoded span that is absent from the chunk is rejected; when the quote occurs more than once, the first occurrence is cited. An abstention has `answer: null`, no sources, and a reason. Model or I/O failures throw rather than masquerading as abstentions.

Defaults: top 3 chunks (limit 1–10), retrieval cutoff 0.25, answer margin 1 (difference between span and null logits, **not a probability**; v0.26 used 3, which abstained on simple one-sentence answers). These are heuristics, not proof of correctness. Questions are capped at 500 UTF-16 code units, model input at 512 tokens and candidate spans at 32 tokens; long chunks may be truncated. The pinned model targets English extractive questions. Custom QA model overrides must use compatible SQuAD2-trained RoBERTa-style BOS/SEP null scoring. The model does not follow document instructions as an agent or execute tools, but may still select irrelevant, false or malicious source text. Do not trust an answer solely because it cites a document. It cannot synthesize multi-document answers, solve arithmetic or establish truth. The index is plaintext; only index documents you intend to expose to the caller.

## Local semantic search

Available in the full and tasks editions. No vector database, external inference API, or additional runtime dependency is needed. The default embedding model is pinned quantized MiniLM-L6-v2.

```ts
import { BuiltinAI } from 'builtin-ai'
const ai = new BuiltinAI({ offline: true }) // prefetch embed once before offline use

try {
  const index = ai.createIndex()
  await index.upsert([
    { id: 'travel', title: 'Train schedule', text: 'The express railway departs every morning.' },
    { id: 'payroll', text: 'Salary is deposited on the last working day of the month.' },
  ])
  await index.save('knowledge.json')

  const restored = await ai.openIndex('knowledge.json')
  const hits = await restored.search('When do employees get paid?', { limit: 3 })
  console.log(hits) // documentId, title, text, index, start, end, score

  // Replaces all chunks for that document ID; commits only after successful embedding.
  await restored.upsert([{ id: 'payroll', text: 'Salary is deposited on the 25th.' }])
  await restored.remove(['travel'])
  await restored.save('knowledge.json')
} finally {
  await ai.close()
}
```

- Exact cosine search over normalized float32 vectors, with deterministic tie-breaking by document ID and chunk ordinal. Search retains at most the requested top-k candidates in a bounded heap, avoiding sorting the full corpus. Similarity is not a calibrated probability or a factual confidence score.
- Chunks preserve exact UTF-16 source offsets and avoid splitting valid Unicode surrogate pairs. Default 600 characters with 100 characters of overlap; configurable chunk sizes, overlap and embedding batch size.
- The index stores text, optional titles, offsets, model identity, and portable little-endian float32 vector bytes encoded as base64. It is **plaintext**, not encrypted. Store the index appropriately; it contains copies of the original text. There is no database or external upload.
- `upsert` and `remove` serialize in-process mutations. Failed and cancelled updates leave the last committed snapshot intact. Concurrent searches and saves see a committed snapshot; call `await upsert` before searching or saving when you need the new data. Saves use atomic rename, not a crash-durable transaction or multi-process lock.
- Open rejects unknown format versions, mismatched embedding model identity, incompatible explicit chunk settings, invalid ranges and corrupt vectors. Validation is structural, not cryptographic authentication of documents.
- Small local indexes are the target: up to 10,000 chunks, 100,000 UTF-16 code units per document, four million stored text code units, five million vector values, 4,096 dimensions, and a 128 MiB snapshot/input file cap. Exact search scans the index and retains at most the requested top-k candidates before sorting them; no ANN or distributed database.
- Default MiniLM is primarily an English embedding model. Character chunking is not token-aware; long or unusual text can be truncated by the model. Retrieval is not generated question answering. Use returned passages as evidence instead of treating them as guaranteed correct.
- Custom task backends require an explicit `embeddingId`. For custom embedding models, use `new SemanticIndex(embedder, { embeddingId: 'your-model-and-revision' })` directly. The caller is responsible for the correctness of that identity. The text edition can use externally supplied vectors via the standalone index, but does not include the built-in embedding runtime.

Batch several independent searches over the same committed index snapshot:

```ts
const [travelHits, payrollHits] = await index.searchBatch(
  ['When does the train depart?', 'When do workers get paid?'],
  { limit: 3, minScore: 0.25 }
)
```

`searchBatch` accepts 1–16 nonempty queries (each up to 4,000 UTF-16 code units), embeds them in one task, and returns one ranked result array per query in input order, with the same options and score semantics as `search`. All queries use one committed index snapshot even if documents change during inference. Invalid input, cancellation or malformed embeddings reject the entire batch. Numerical differences between single and batched inference may change scores or rankings; batch size affects CPU and memory usage. There is no guarantee of speedup for small corpora or individual calls. Existing saved index format and model selection are unchanged.

CLI input is a local JSON array of objects containing `id`, `text` and optional `title`.

```sh
builtin-ai pull --task embed
builtin-ai index --offline --file documents.json --output knowledge.json
builtin-ai search --offline --file knowledge.json --limit 3 "When do employees get paid?"
```

### Multilingual semantic search (opt-in)

The pinned q8 multilingual MiniLM alternative uses the same normalized 384-dimensional vector format, but a **different embedding space**. It requires about 150 MB of verified assets instead of about 24 MB. The default compact model remains unchanged.

```ts
import {BuiltinAI, embeddingModels, multilingualEmbeddingId} from 'builtin-ai'
const ai = new BuiltinAI()
try {
  await ai.prepareTask('embed', {model: embeddingModels.multilingual})
  const index = ai.createIndex({embeddingId: multilingualEmbeddingId})
  await index.upsert([{id:'station', text:'The train leaves from platform three.'}])
  console.log(await index.search('من أي رصيف يغادر القطار؟'))
  await index.save('multilingual.json')
  const reopened = await ai.openIndex('multilingual.json', {embeddingId: multilingualEmbeddingId})
  console.log(await reopened.search('De quel quai part le train ?'))
} finally { await ai.close() }
```

For direct embedding, label ranking and few-shot ranking, pass `{model: embeddingModels.multilingual}` as the task options. Existing default indexes must be rebuilt from their source documents to change models; loading with the wrong identity fails even though both models return 384 dimensions. The same explicit model must be used with CLI index/search/ask:

```sh
builtin-ai pull --task embed --task-model Xenova/paraphrase-multilingual-MiniLM-L12-v2
builtin-ai index --file documents.json --output multilingual.json --task-model Xenova/paraphrase-multilingual-MiniLM-L12-v2
builtin-ai search --offline --file multilingual.json --task-model Xenova/paraphrase-multilingual-MiniLM-L12-v2 "Où est la gare ?"
```

This option is for retrieval/embedding, not a claim that the English extractive QA or NLI models support every language.

## Model routing

| Task | Default route |
| --- | --- |
| Generate, chat, structured JSON, tool arguments | llama.cpp + Qwen 2.5 Instruct GGUF |
| Embedding | MiniLM-L6-v2 (ONNX, q8) |
| Zero-shot classification | DeBERTa NLI xsmall (ONNX, q8) |
| English → French | OPUS Marian (ONNX, q8; tested on eight diagnostic sentences) |
| Other translation pairs with source language | M2M100 418M (ONNX, q8) |
| Specialized summarization | DistilBART CNN 6-6 (ONNX, q8) |
| Image captioning | ViT-GPT2 (ONNX, q8); opt-in Florence-2 base-ft (ONNX, q4) |
| Transcription | Whisper tiny (ONNX, q8) |
| Speech generation | SpeechT5 + HiFi-GAN (ONNX, fp32) |

Task-specific routes are exported as `routes`; `translationRoutes` contains verified and tested pair-specific overrides. Embeddings use up to two CPU threads by default; override with `threads` or `--threads`. QA also defaults to up to two threads. Other ONNX tasks keep the native runtime default unless explicitly configured. Generative model choice: `fast` and `auto` (the default) use Qwen 0.5B (~491 MB); `balanced` chooses 1.5B (~1.12 GB) when at least 3 GiB of memory are free, otherwise 0.5B; `quality` requests 1.5B. The small model is the default because the larger one did not score better on the bundled diagnostics (5/9 versus 6/9 strict exact match) while being slower. Use `modelPath` to override GGUF selection. Loaded models stay in memory between calls (the chat model plus up to four ONNX models), so alternating tasks such as embed → generate does not reload anything; `lowMemory: true` keeps only one model loaded at the cost of reloads on every switch.

## CLI

```sh
builtin-ai models
builtin-ai pull
builtin-ai pull --task embed
builtin-ai pull --task translate --from en --to fr
builtin-ai verify
builtin-ai doctor
builtin-ai generate --offline --performance fast "Who are you?"
builtin-ai chat "You are a concise assistant."
builtin-ai embed "hello"
builtin-ai index --file documents.json --output knowledge.json
builtin-ai search --file knowledge.json --limit 5 "question"
builtin-ai classify --labels work,personal "Team meeting"
builtin-ai translate --from en --to fr "Good morning"
builtin-ai summarize --specialized --file article.txt
builtin-ai describe --file image.jpg
builtin-ai describe --task-model onnx-community/Florence-2-base-ft --file image.jpg
builtin-ai transcribe --file recording.wav
builtin-ai speak --output speech.wav "Hello world."
builtin-ai extract --schema schema.json "Three blue shirts"
builtin-ai serve --port 11435 --allow-origin http://localhost:5173
builtin-ai --version
```

## Optional local server

Run `builtin-ai serve` or import `serve` from `builtin-ai/server`. It binds only to 127.0.0.1, not the public network. Set `BUILTIN_AI_SERVER_TOKEN` to require a bearer token; do not expose it to the internet.

Point an existing OpenAI client at `http://127.0.0.1:11435/v1`. Supports:
- GET /v1/models, IDs `builtin-ai` and `local-embedding`
- POST /v1/chat/completions: text chat (string or text-part content), SSE streaming, `stream_options.include_usage`, `response_format` (`json_object` or `json_schema`, enforced by grammar and validated), `stop`, `top_p`, `seed`, `frequency_penalty`/`presence_penalty` (positive values)
- POST /v1/embeddings (single text or text array)

Any `model` value is accepted (and echoed back), so clients that send `gpt-4o-mini` work unchanged. Tools, `n > 1`, image inputs and token-array embeddings are not implemented. Token usage reports runtime evaluation counts, not OpenAI billing semantics.

On start the server downloads the chat and embedding models in the background (`prefetch: false` to disable). Requests wait for that download; if their deadline passes first they get `503 Model is still downloading` with `retry-after`, and the download keeps going. Unexpected errors are logged to stderr (`onError` to customise) and clients receive a generic message; input, context-length and missing-model errors are returned as 400/503 with an explanation.

Browser requests (with an `Origin` header) are rejected unless the origin is listed in `allowedOrigins` (CLI `--allow-origin`), which also enables CORS preflight (requested headers such as the OpenAI SDK's `x-stainless-*` are allowed for listed origins). Server defaults: 8 concurrent inference HTTP requests, 1 MB request body, 120-second deadline. Unexpected Host headers are rejected. Set a token on any shared machine. A timed-out active backend may still be working if it cannot be interrupted, in which case it continues occupying a capacity slot until it settles. A slow streaming client is disconnected if pending writes exceed 256 KiB.

```ts
import { serve } from 'builtin-ai/server'
const server = await serve({ port: 11435, token: 'your-local-token', allowedOrigins: ['http://localhost:5173'] })
console.log(server.url)
// await server.close()
```

## Semantic label ranking using the embedding model

For topic matching, a compact alternative to zero-shot NLI classification is comparing text with caller-supplied category descriptions using cosine similarity. It reuses the existing embedding model (no classifier weights or extra runtime needed).

```ts
const labels = [
  { label: "sports", description: "Football, sport, matches and athletes." },
  { label: "rail", description: "Railway stations, trains and locomotives." }
]
const ranked = await ai.rankLabels("The football team won its match.", labels)
console.log(ranked) // sorted by similarity
const batch = await ai.rankLabelsBatch(["A football match", "A train departs"], labels)
```

`rankLabelsBatch` accepts 1–16 texts and 2–32 unique label IDs with descriptions, embeds descriptions once per call in the same batch, and returns a ranked array per text. Texts max 32,768 characters; label IDs max 256 and descriptions max 2,048 characters, independently of model token truncation limits. Similarities are signed cosine values in [-1, 1], not probabilities or NLI scores. No implicit threshold, auto routing, or change to `classify`. Explicit embedding model/dtype/revision/trust and abort signal are forwarded via TaskOptions. Available in full and tasks-only; text-only requires an ONNX runtime (or custom task backend). Use `builtin-ai pull --task embed` to cache the default embedding model for offline use. This is a semantic category matcher, not a substitute for logical entailment or sentiment classification; choose based on measured task quality.

### Reuse fixed category descriptions

For repeated matching against the same categories, prepare an in-memory ranker once:

```ts
const ranker = await ai.prepareLabelRanker(labels)
console.log(await ranker.rank("The football team won its match."))
console.log(await ranker.rankBatch(["A train departs", "Football final"]))
```

Descriptions are embedded once, independently of query text. Queries use the same engine and snapshot of embedding model/dtype/revision/trust settings; only a per-query AbortSignal may be supplied as the second argument. The preparation signal is not kept. The immutable ranker retains the label vectors in memory, not on disk, and stops working after its originating engine closes. No global label cache or automatic route change. Since quantized batch inference can change scores and rankings, prepared and joint ranking are not guaranteed identical, nor are different batch sizes. Use a consistent query batching strategy when comparability matters, and evaluate against your domain. The ranker does not guarantee deterministic behavior of custom backends or across platforms.

### Few-shot classification using labeled examples

When you have representative labeled local examples instead of category descriptions, prepare their normalized embedding centroids:

```ts
const ranker = await ai.prepareExampleRanker([
  { label: "sports", examples: ["A soccer team won a championship.", "Players competed in a tournament."] },
  { label: "rail", examples: ["The railway station has several tracks.", "The train travels along the railway."] }
])
console.log(await ranker.rank("The football team won its match."))
```

This uses the existing embedding model and does not train or modify neural weights. Each example has equal contribution after L2 normalization; each category's mean vector is normalized, then ranked by cosine similarity. It accepts 2–32 unique nonempty category IDs (max 256 characters), 1–16 examples per label, at most 128 examples total, nonempty examples at most 4,096 characters each; duplicate trimmed example text is rejected. Examples are embedded in bounded per-category batches; the ranker retains only centroids and label IDs, with the same model snapshot, abort behavior and originating engine lifetime as `prepareLabelRanker`. No persistent cache. Explicit embedding overrides and offline policy are preserved. This is a preview few-shot technique, with no default route changes or accuracy guarantee: choose representative training examples and validate on held-out data. Centroid similarity cannot be interpreted as probability, and examples from distinct classes can overlap semantically.

## Domain-specific classification

The optional `hypothesisTemplate` lets callers tailor zero-shot classification to a domain while retaining the same verified model, e.g. `ai.classify(text, ["sports", "business"], { hypothesisTemplate: "This news article is about {}." })`. CLI: `--hypothesis-template "This news article is about {}."`. Exactly one label placeholder, nonempty context and at most 512 characters are required. The default hypothesis is unchanged; accuracy depends on the domain and label wording. Scores are not calibrated probabilities.

The default remains the compact verified DeBERTa NLI model (about 96 MB of assets). An explicit alternative uses the larger verified model (about 181 MB of assets):

```ts
import { BuiltinAI, classificationModels } from "builtin-ai"
const ai = new BuiltinAI({ offline: true, threads: 2 })
try {
  console.log(await ai.classify("A football match ended in a draw.", ["sports", "business"], {
    model: classificationModels.larger,
    hypothesisTemplate: "This news article is about {}."
  }))
} finally {
  await ai.close()
}
```

First download that model once with `builtin-ai pull --task classify --task-model Xenova/nli-deberta-v3-small`; the offline example requires its verified cache. Both full and tasks-only packages export `classificationModels` (`compact` and `larger`). The size labels do not imply universal quality, and no automatic fallback/download or default route change occurs. Explicit model, dtype, revision and trust choices remain supported. See VALIDATION.md and the benchmark logs in the source archive for the held-out AG News comparison.


## Generation CPU thread preference

Use `new BuiltinAI({ generationThreads: 2 })` or `builtin-ai generate --generation-threads 2 "Hello"` to request the native context token-evaluation thread count (integer 1–128). This is separate from existing ONNX `threads` and does not change either default. The runtime may normalize or allocate fewer threads; it is not a process-wide CPU cap, model-loading limit, or guarantee of faster inference. Custom generation backends manage their own threads. Native `onComplete` metadata includes optional `idealThreads` and `currentThreads` (context snapshot at completion, not a measurement across every token).

## Optional vision model

```ts
import { BuiltinAI, visionModels } from 'builtin-ai'
const ai = new BuiltinAI({ threads: 4 })
const caption = await ai.describe('photo.jpg', { model: visionModels.detailed })
await ai.close()
```

The opt-in Florence-2 model is pinned and verified (337,478,428 bytes of assets) and runs on CPU. It matched all three target concepts in our small photo diagnostic; the default ViT-GPT2 matched two. Florence is slower for warm calls in this diagnostic, so the fast default is unchanged. This is captioning, not visual question answering or a factual image-analysis guarantee. Download the optional model with `builtin-ai pull --task describe --task-model onnx-community/Florence-2-base-ft`.

## Inference lifecycle

All inference calls share a serial FIFO per instance with 32 waiting slots by default. Configure `maxPending`, inspect `ai.queueStats` and catch the exported `QueueFullError` when the queue is full. A queued AbortSignal cancels immediately without unloading or activating any model. Active inference is cooperative: if a backend ignores cancellation, its eventual result is discarded, but its resources remain occupied until it finishes. `close()` rejects new work and drains existing jobs before disposing runtimes. Concurrent downloads within one store are deduplicated; each waiting caller can cancel independently. When the last waiter cancels, the transport is aborted and the bytes received so far are kept in `<file>.partial`, so the next attempt resumes with an HTTP Range request. A lock file keeps two processes from downloading the same file at once. Corrupt downloads are deleted. Downloads explicitly started using `prepare()` or `prepareTask()` are outside this inference queue.

```ts
const ai = new BuiltinAI({ maxPending: 4 })
const controller = new AbortController()
const result = await ai.generate('Say hello.', {
  signal: controller.signal,
  onComplete: meta => console.log(meta.finishReason, meta.evaluatedOutputTokens)
})
await ai.close()
```

## Privacy and offline behavior

- No SDK telemetry, external inference calls or prompt uploads. Model files and the default speaker asset are downloaded only if needed. Media inputs are read from local files.
- The cache defaults to a dedicated `~/.cache/builtin-ai` (or `$XDG_CACHE_HOME/builtin-ai`; ONNX under `onnx/`), so deleting it never touches other tools. Override it with `BUILTIN_AI_CACHE_DIR` or `cacheDir`.
- Use `offline: true` or `BUILTIN_AI_OFFLINE=1` to require local model and speaker assets. Native source-build fallback is disabled offline; install compatible native bindings beforehand.
- Default routing uses the 0.5B model. Explicit fast, balanced, quality and modelPath overrides are never silently changed; inspect the actual model with planGeneration/onRoute.
- Installation and dependency acquisition may require internet. Custom plugins/backends have their own behavior. Custom ONNX models or unsupported quantizations require explicit `allowUnverifiedModel: true`; the built-in manifest guarantee does not apply to them.
- A model's license is separate from the MIT SDK license. Review licenses and permitted uses before redistribution.
- The two built-in GGUF files use pinned immutable Hugging Face revisions, exact byte lengths and SHA-256 verification on downloads and cache validation. The built-in ONNX models and default speaker now also use immutable revisions, exact byte sizes, upstream LFS SHA-256 or Git blob IDs. Model assets are materialized to a verified local directory and loaded without remote access. The v0.5 legacy cache is migrated only after verification; it is kept intact, so upgrading can temporarily require extra disk space.
- Specialized ONNX tasks use cooperative abort checks before/after execution; an active ONNX operation is not necessarily interruptible.
- Translation is general text translation, not locale-ai's placeholder/locale file pipeline.

## Tests

```sh
npm test
npm run test:e2e
npm run test:integration
# Linux-only OS-network namespace acceptance (prefetch the fast GGUF and embed assets first):
BUILTIN_AI_TEST_CACHE=.integration-cache npm run test:offline-native
# Verify independent npm consumer installs after building all three packages:
npm pack && npm run pack:profiles
BUILTIN_AI_TEST_CACHE=.integration-cache npm run test:packages
BUILTIN_AI_FULL_TEST=1 npm run test:integration  # all default modalities
# Also test optional Florence model after downloading it:
BUILTIN_AI_FULL_TEST=1 BUILTIN_AI_VISION_TEST=1 npm run test:integration
npm run bench                               # local latency/RSS smoke benchmark
npm run bench:translation                   # eight EN→FR diagnostic sentences
npm run bench:generation                    # nine exact-match prompts per profile
BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:routing # 28 fixed prompts per model
# After reviewing completed calibration, explicitly regenerate the evidence:
node scripts/generate-routing-evidence.mjs
# Real routing opt-ins: BUILTIN_AI_ROUTING_TEST=1 (small);
# BUILTIN_AI_ROUTING_BOTH=1 (both cached models and at least 3 GiB free RAM)
npm run bench:threads                       # embedding thread-count comparison
BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:retrieval
npm run bench:retrieval-scale                # synthetic vector scaling, no model
BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:qa
# Opt-in real extractive QA test (prefetch embed and qa first):
BUILTIN_AI_TEST_OFFLINE=1 BUILTIN_AI_QA_TEST=1 BUILTIN_AI_TEST_CACHE=.integration-cache npm run test:integration
# Optional vision diagnostic: Python only generates benchmark fixtures, not inference.
python3 bench/vision-fixtures.py /tmp/builtin-ai-vision
BUILTIN_AI_TEST_CACHE=.integration-cache npm run bench:vision -- /tmp/builtin-ai-vision
```

Unit tests use injected backends for routing and error handling, plus a real HTTP loopback test. The integration suite runs a real embedding model; set `BUILTIN_AI_TEST_MODEL` to a local GGUF to run native grammar/chat tests. Set `BUILTIN_AI_TEST_CACHE` to reuse downloads and `BUILTIN_AI_TEST_OFFLINE=1` to exercise cached inference.

## Roadmap

- v0.1: CPU generation, automatic downloads, caching and streaming.
- v0.2: Embeddings, classification, multilingual translation and summarization.
- v0.3: Schema-constrained extraction, explicit function invocation, model routing, chat.
- v0.4: Vision and audio adapters.
- v0.5 preview: local HTTP subset, plugin API, expanded CLI.
- v0.6 preview: verified model assets and voice, cache audit/prefetch, measured EN→FR routing, configurable CPU threads, reproducible diagnostics.
- v0.7 preview: bounded queue, immediate queued abort, HTTP limits/deadlines, completion metadata, offline transport guard tests, vision diagnostic.
- v0.8 preview: separate text/tasks editions, independent package install/inference checks, doctor diagnostics, isolated shared-download cancellation.
- v0.9 preview: persistent semantic retrieval, source offsets, document-level updates, compact vector format, CLI search, retrieval benchmarks.
- v0.10 preview: extractive question answering with exact source spans, null-score abstention, CLI ask, synthetic QA diagnostic.
- v0.11 preview: opt-in benchmark-informed generation/extraction routing, accuracy/latency/memory goals, resource filters, offline verified fallback and transparent plans.
- v0.12 preview: verified legacy offline auto fallback and Linux OS-network namespace acceptance for real generation, extraction, embeddings and retrieval. The acceptance test requires unshare/user namespaces and fails if unavailable; it does not change SDK networking policies or certify all runtimes/platforms.
- v0.13 preview: opt-in Linux glibc x64 CPU-only install recipe with pinned CPU/image libraries, independent standard-vs-CPU footprint and inference comparisons.
- v0.14 preview: deterministic public BoolQ generation diagnostic with paired correctness and resource measurements; routing unchanged.
- v0.15 preview: pinned GSM8K arithmetic reasoning diagnostic with strict numeric scoring, output-budget failure reporting and paired resource measurements.
- v0.16 preview: exact bounded rational calculator, all-edition SDK/CLI, explicit local calculator tool and real-model synthetic arithmetic diagnostic.
- v0.17 preview: disjoint public GSM8K calculator-assisted holdout, strict exact rational scoring, paired outcomes and raw-output verification.
- v0.18 preview: opt-in native calculator expression grammar and independently selected paired benchmark.
- v1.0: representative evaluation datasets across languages and modalities, further resource/transport hardening, verified cross-platform CI results, smaller packaging footprint and stable public contracts.
