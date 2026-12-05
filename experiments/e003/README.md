# E003a — Representation and deterministic lowering pilot

E002's initial gate passed (PR #2). This independent PR deliberately does not choose a final IR or backend. H2 remains untested with actual LLMs.

## Candidate semantics

One pure function, parameters/results are 32-bit bit patterns, typed internal i32/bool values, explicit signed/unsigned comparisons, wrapping arithmetic, bounded fold, lexical immutable let. No imports, memory, recursion or arbitrary code. Compact S-expression and JSON AST are two serializations of the same AST; both go through one deterministic type/resource verifier and binary Wasm emitter. WAT is also emitted. Function signatures from task manifest. This is a narrow experimental IR, not a syntax commitment or formal proof of lowering correctness. Limits: 8192 source bytes, 64 AST depth, 1024 nodes, arity <=8, literal fold limit <=256, conservative estimated operation budget <=100000. The budget is an engineering check, not a formally verified runtime bound. Node/V8 and lowering remain trusted.

Example: (fn (a b) (let s (add a b) (if (lt_u s a) -1 s)))

## Corpus and methods

15 pure integer tasks, independent handwritten oracles, disjoint public examples and holdout edge cross-product plus seeded random vectors. 11,559 holdout vectors in total (after excluding public examples); 23,118 checks for the two IR encodings. Some tasks use native Rust primitives such as saturating_add, wrapping_pow and reverse_bits; this intentionally allows the familiar-language baseline to benefit from its standard library. The WAT controls are flat and folded renderings of the same lowered AST, not optimal handwritten WAT. All representations checked against the same oracle, not simply compared against each other. Rust and WAT external reference checks in CI.

## Reproduce

    node --test experiments/e003/ir.test.mjs
    node experiments/e003/evaluate.mjs e003-out
    node experiments/e003/bench.mjs > e003-out/lowering.json
    npm install --prefix experiments/e003 --ignore-scripts --no-audit --no-fund
    node experiments/e003/verify-external.mjs e003-out
    python3 -m pip install -r experiments/e003/requirements.txt
    python3 experiments/e003/token_metrics.py e003-out

The external reference runner executes only trusted repository sources. Do not feed model-generated WAT/Rust to it. Use the separate candidate judge below.

## Local results (2026-12-05)

Node 22.16.0, V8 12.4.254.21-node.26, AMD EPYC 9V74, Linux 6.18.64. Six tests passed including invalid syntax, signature/type/arity, scope, literal bounds, resource budget and full corpus. Both IR representations lower to identical bytes for each reference; all 23,118 disjoint holdout checks passed.

15 reference solution sizes including newline: compact IR 868 bytes; JSON AST 1232 bytes; flat WAT 4366 bytes; idiomatic Rust 957 bytes. These are byte lengths only, not model token use. CI measures o200k_base and cl100k_base tokenization of verified reference solutions, including folded WAT. Actual models may choose different algorithms and need different prompts/repairs; no H2 conclusion from static tokenization.

Warm parse + type/resource check + deterministic binary/text lowering + WebAssembly.validate, 50 warmup + 200 measured calls per task/format; pooled 3000 measurements per format. S-expression p50 0.015824 ms, p95 0.050506 ms, p99 0.168704 ms; JSON p50 0.013050 ms, p95 0.038418 ms, p99 0.160341 ms. Repeated inputs, no JIT instantiation or inference. Different semantic/complexity workloads can differ materially. CI repeats and uploads raw data.

## Real agent trial protocol (E003b)

Generate prompt or balanced randomized manifest (no model calls):

    node experiments/e003/prompt.mjs pow_wrap air
    node experiments/e003/trial-plan.mjs --models model-A,model-B --tasks mix,clamp_signed,sat_add_u,pow_wrap,nested_sum --reps 2 --seed 82623 > trial-plan.jsonl
    node experiments/e003/evaluate.mjs judge pow_wrap sexpr candidate.air public
    node experiments/e003/evaluate.mjs judge pow_wrap sexpr candidate.air holdout 123456

The pilot is 80 independent model trials. Every model/format gets the same task and public examples; format-specific grammar instructions are necessarily different. Record exact provider/model/version/effort, sampling parameters, token limits, input/cached/output/reasoning tokens, latency, failures, retries and cost; reset context per trial; randomize order; equal repair budget (e.g. at most two repairs using only public diagnostics); final heldout result not shown until after trial. Keep references, oracle code and holdout seed out of model context; this public development corpus is not a permanent secret benchmark and must be complemented by fresh tasks/independent seeds. Score accepted fraction, total input+output+reasoning as actually billed (avoid double-counting), wall time and cost per accepted task including failures, with per-model paired comparisons and uncertainty. Compare new and familiar representations, not just output length. Use exact provider usage logs, not tiktoken as cost proxy. Record truncation/timeout and unsuccessful trials.

IR judge supports public counterexamples or aggregate holdout pass/fail. A separate experimental Docker judge now supports all four formats; smoke tests in CI. The candidate container receives inputs, not expected answers or oracle code. Do not execute arbitrary model code in the trusted reference CI. Model endpoint/credentials and independent inference trials unavailable in current environment; no actual trial has been run. Later expand to multi-function, arrays/strings/memory, effects and representative change tasks. Do not choose language until H2 evidence. E004 graph/cache design can be representation-agnostic.

## Candidate judge prototype

    docker build -t anette-e003-judge:local experiments/e003
    node experiments/e003/judge-candidate.mjs mix wat candidate.wat public
    node experiments/e003/judge-candidate.mjs mix rust candidate.rs holdout 123456

The container has no mounted host paths or oracle, no network, read-only root, non-root UID, dropped capabilities, no-new-privileges, memory/pid/CPU/time caps, writable size-limited /tmp. Host compares results and emits only public counterexamples. Wasm section and exported signature restrictions; Rust forbids unsafe, but Docker is not a formal safety proof or adequate sandbox for adversarial hostile code on a sensitive host. Run on a disposable no-secret worker; constraints on semantic effects and execution resource guarantees are incomplete. Local IR protocol smoke passed; Docker unavailable locally, CI smoke pending. Judge wall time includes container start and is not engine compilation latency. Toolchain version in container pinned to Rust 1.90.0 for pilot, distinguish from reference CI toolchain.

First reference CI (run 47463691540) passed local IR tests, failed WABT readWasm on Node pooled Buffer (backing buffer larger than actual module). Exact-length Uint8Array copy added; rerun required.

## E003b executable trial driver

A sequential OpenAI-compatible chat-completions driver now consumes the balanced JSONL plan, sends only public prompts, runs the same isolated judge for all formats, allows bounded public-only repairs, evaluates holdout once, records provider-reported usage and exact source/diagnostics per attempt, and resumes without repeating completed or interrupted requests. No real endpoint configured or used in CI; tests use fixture responses and a mock HTTP server. The public corpus is a pilot, not a held-out secret benchmark.

Example on a disposable no-secret worker with a local OpenAI-compatible inference endpoint (adjust endpoint/model to your server):

    node experiments/e003/trial-plan.mjs --models your-model --tasks mix,clamp_signed,sat_add_u,pow_wrap,nested_sum --reps 2 --seed 82623 > trial-plan.jsonl
    docker build -t anette-e003-judge:local experiments/e003
    node experiments/e003/run-trials.mjs --plan trial-plan.jsonl --out trials-pilot --endpoint http://127.0.0.1:1234/v1 --holdout-seed 123456 --allow-local-judge --max-trials 4
    node experiments/e003/run-trials.mjs --plan trial-plan.jsonl --out trials-pilot --endpoint http://127.0.0.1:1234/v1 --holdout-seed 123456 --allow-local-judge --max-trials 4 --resume
    node experiments/e003/summarize-trials.mjs trials-pilot

Run all formats/blocks before interpreting paired results; max-trials caps new trials per invocation, with at most repairs+1 model requests each. Remote endpoint requires explicit --allow-remote, HTTPS, and --max-trials. Optional API credential via ANETTE_MODEL_API_KEY environment (never persisted or sent to judge); provider-specific options --token-field max_completion_tokens, --reasoning-effort, --temperature, --max-tokens and --repairs. The transport is OpenAI-compatible, not a guarantee of compatibility with every provider or model. No automatic retry of API errors or incomplete requests, because they may incur charges. Use a new experiment/plan for explicit retries. Missing token usage remains unknown; reasoning and cached tokens are subsets, not added to totals. Optional price JSON mapping model to {"input":rate,"cachedInput":rate,"output":rate} in currency units per million tokens for calculated estimates; not invoices.

For real generated code, prefer a disposable isolated judge host without credentials; --judge-command /absolute/path/to/trusted-wrapper may send the candidate to such a worker (arguments task format candidate-file public|holdout [seed]; return judge JSON). Docker on a sensitive host is not a robust adversarial sandbox. No model-generated native code executed outside the existing isolated candidate judge. Result directories contain source, prompt and provider response usage, so treat them as experiment data; do not commit secrets. Endpoint credentials are never written, but arbitrary model text may itself contain sensitive content if prompts are modified. CI smoke is mock-only, not an actual LLM trial.

## E003b review prerequisites (PR #17)

Wasm execution (AIR/JSON/WAT) now occurs in a separate process within the existing disposable sandbox and receives a five-second wall-time budget, matching Rust execution; Wasm budget includes child startup/validation. Rust build timeout is separately classified. Candidate timeouts trigger ordinary repairs; unexpected worker errors remain infrastructure failures. Tests include infinite WAT and Rust programs. Trial-only holdout adds seeded correlated boundary probes without changing static reference counts. Summary reports input, output, cached and reasoning usage separately with missing usage counts and candidate timeout counts. Optional `--accept-fence` unwraps exactly one complete outer Markdown fence, consistently across formats; original response and judged candidate are recorded separately. Resume version bumped to 2; the earlier strict smoke results are not overwritten. Choose normalization and sampling settings before gate trials. No new IR or runtime. Tiny CPU smoke (#19) is pipeline evidence only, not a basis for a language decision. Review CI: run 47532713850 passed.

## E003b paired analysis

The summary reports 5,000 deterministic task-cluster bootstrap draws per model, keeping every repetition and representation paired. Total input + output usage includes unsuccessful candidate attempts and repair. Each draw compares against the lower tokens-per-accepted-task Rust/WAT baseline; the acceptance delta is against that same baseline. Undefined draws are counted; any undefined draw makes that interval null rather than silently dropping it. Incomplete blocks, missing usage, and infrastructure failures are ineligible for gate interpretation (still reported in the basic metrics). These are descriptive estimates, not an automatic decision: the owner-approved task set, repetition count, two independent model families, and thresholds are separate prerequisites. Public fixture and smoke runs are not gate evidence.
