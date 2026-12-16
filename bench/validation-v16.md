# local-ai v0.16.0 — validation

## Milestone: exact deterministic arithmetic with explicit local tool integration
Highest-semver Library release v0.15.0 (SHA-256 eebbcd6c5e8242144312174a7d3760d40ea5a201cef9cf5786e8b7c2cc82f192) matched the surviving workspace archive. Reused existing dependencies and verified Qwen/MiniLM cache. Baseline 72/72 passed. No new runtime dependency or route policy, model override, network transport, public existing API, or automatic tool selection change.

New public pure calculate(expression) API in full/text/tasks editions, JSON CLI calculate command, CalculationResult, CalculationError and read-only calculatorLimits. Full/text additionally export createCalculatorTool(), an explicit caller-selected tool descriptor compatible with BuiltinAI.call. The deterministic evaluator parses a restricted ASCII arithmetic grammar and computes with exact BigInt rational numbers; syntax does not permit identifiers, variables, function calls, dynamic code, comments, exponents, implicit multiplication, units or percent signs. All input is parsed without eval, dynamic execution or I/O. Exact reduced numerator/denominator strings (positive denominator), integer or reduced-fraction exact string. Fraction results are not rounded. CalculationError code BUILTIN_AI_CALCULATION_ERROR on syntax, zero denominator, or bound violations.

Limits: 1,024 characters, 256 tokens, 32 recursive unary/parenthesis levels, 128 decimal digits per literal, 512 digits per reduced intermediate numerator/denominator. Arithmetic products use bounded operands, reduction uses gcd. A valid generated arithmetic expression can still represent the wrong task; never treat syntactic validity as semantic correctness. The caller chooses the tool and can inspect arguments.expression. No hidden retries or repair of malformed expressions.

## Deterministic and offline checks
- Final regression suite 78/78 passed (six added tests). Baseline 72/72. Covers precedence, rational precision beyond IEEE-754 safe integer, negative/zero canonicalization, malformed/executable syntax, division by zero, each resource bound, explicit modelPath dispatch, schema rejection, and CLI no-cache behavior.
- One regression compares 300 deterministically seeded random expression trees against independent Python Fraction oracle fixture; all 300 match exactly. Python is a development verification tool only, not a runtime dependency. Generator bench/calculator-oracle.py, fixtures test/fixtures/calculator-oracle.json.
- The 16 frozen synthetic benchmark reference expressions were additionally independently checked against Python Fraction AST arithmetic (no eval); all 16 verified, see bench/validation-v16-reference.log.
- Linux network-namespace acceptance of direct calculator API: distinct namespace, only lo interface, TCP probe to 192.0.2.1:9 denied ENETUNREACH, exact 10000000000000001 produced with BUILTIN_AI_OFFLINE=1 and an empty model cache that remained empty. No JS network monkeypatch for that check. Source-level direct calculator only; does not retest every native inference task or assert no network syscalls. Log bench/validation-v16-native-calculator.log.

## Real CPU inference diagnostic
16 fixed synthetic questions (8 explicit arithmetic expressions, 8 short word problems), created before running either mode. Same questions for both models and modes; reference expression/answer not sent to model. This is not independent GSM8K or a representative natural-language benchmark. Four separate processes using pinned Qwen2.5 0.5B and 1.5B GGUFs, offline with JS guard, CPU, temperature 0, context 2048, one warmup, direct answer maxTokens 32, explicit tool maxTokens 48. Tool uses real native JSON grammar and Ajv via BuiltinAI.call; generated expression validated by bounded parser. Direct answer requires bare integer/decimal/fraction and exact rational match. Different prompts/output budgets mean no causal isolation of grammar from prompting. Timings include SDK overhead and peak RSS is whole process. Linux glibc x64 Node v24.24.0, npm 11.21.3, AMD EPYC 9V74, 9 logical CPUs visible.

| Model | Mode | Correct | Explicit expressions | Word problems | Invalid outputs | Errors | Mean ms | Peak RSS bytes |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B | direct | 6/16 | 2/8 | 4/8 | 1 | 0 | 269.5358 | 977698816 |
| Qwen2.5 0.5B | tool | 12/16 | 7/8 | 5/8 | 3 | 3 | 523.3250 | 1016434688 |
| Qwen2.5 1.5B | direct | 11/16 | 4/8 | 7/8 | 1 | 0 | 553.9087 | 2121408512 |
| Qwen2.5 1.5B | tool | 16/16 | 8/8 | 8/8 | 0 | 0 | 1199.0364 | 2179366912 |

Paired small: both correct 4, direct only 2, tool only 8, neither 2. Medium: both correct 11, direct only 0, tool only 5, neither 0. Small tool failures: lost parentheses on e2 (valid but wrong expression), appended equals-and-answer on w1 and w3, stray closing brace on w7 (all three rejected). All failures recorded, no automatic rerun or correction. Tool assistance improved observed small/medium score but took ~1.94x/~2.16x mean latency, respectively. Small synthetic sample, not a claim of general arithmetic reliability or universal improvement. The earlier GSM8K negative result remains intact; no GSM8K rerun this milestone and no routing promotion.

Raw 64 model outputs (direct answer or executed argument expression, exact result/error, timing and completion metadata) and reports: bench/calculator-v16/. Independent verifier recomputed scores, validated model IDs/hashes, frozen references and raw-report consistency for all 64 rows (bench/validation-v16-verify.log). Tool argument text is retained when handler invoked; raw pre-schema JSON is not exposed by BuiltinAI.call. The three accepted-handler parser failures were observed in the small model; no arbitrary code execution.

## Reproduction
```sh
npm ci
npm test
python bench/calculator-oracle.py # optional oracle regeneration
export BUILTIN_AI_TEST_CACHE="$PWD/.integration-cache"
export BUILTIN_AI_CACHE_DIR="$BUILTIN_AI_TEST_CACHE"
node dist/cli.js pull --performance fast
node dist/cli.js pull --performance quality
BUILTIN_AI_CALCULATOR_OUTPUT="$PWD/bench/calculator-reproduction" npm run bench:calculator
node scripts/verify-calculator-report.mjs bench/calculator-reproduction
```
Use fresh output directory; existing logs are not overwritten. No new macOS/Windows/ARM, broader multilingual/multimodal or GPU verification. All historical results are retained; v0.15 validation copied to bench/validation-v15.md. No npm publication.

### Package verification
All 3 independent CPU-install v0.16.0 npm consumer projects passed TypeScript declarations and actual SDK API probes, including calculator result 3/10, unsafe text rejection, CLI result -10 in an empty model cache that remained empty; full and text ran actual native Qwen calculator tool and obtained 351. Existing full/text generation Paris, measured small routing, native constrained extraction count=3; full/tasks normalized 384-dimensional embedding and persisted retrieval bank also passed. Optional QA/vision not enabled and standard install mode not repeated (historical results retained). Report bench/package-install-cpu-results.json, raw log bench/validation-v16-cpu.log. No extra runtime dependencies; installed consumer footprint measured but no new footprint reduction claim.
