# Research protocol and roadmap

## Method

Hypothesis-driven vertical slices, not a long speculative language implementation. Each experiment has a question, alternatives, baseline, predeclared metrics, reproducible command, environment metadata, raw samples or summaries, limitations and a decision. Record negative results. Keep docs/requirements distinct from measured findings. Use small reviewable PRs; no merge until tests and evidence reviewed. Keep status current; subsequent sessions start from this file and status.md. Avoid citing unverified prior brainstorming as literature.

## Hypotheses

- H1: independently replaceable executable components reduce warm local edit-to-test latency without rebuilds of unchanged callers.
- H2: LLMs generate compact IR with fewer total tokens/repairs than familiar source or WAT. Test on identical held-out tasks; equal models, budgets and acceptance tests; record cache, failures, retries, cost and sampling variation.
- H3: composition of local proof/verification artifacts scales with affected dependency frontier rather than full graph, conditional on complete assumptions. Compare global and incremental validation; invalidate changed contracts, verifier policy and dependency proofs correctly.
- H4: structured graph tools/context reduce agent cost and latency vs ordinary file/terminal access, with same representations and tasks.

## Sequence / gates

0. E000 baseline agent edit loop (added 2026-12-05): measure where time, tokens and cost per accepted change go in a conventional agent loop on familiar languages, before optimizing any part of it. Design and gate below.
1. E001 runtime feasibility: pure i32 functions, one stable caller, real Wasm modules, versioned snapshots, valid and invalid update, rollback, old reader and no caller recompilation. Measure compilation/activation independently; no new language. A minimal dependency-free Node WebAssembly spike is acceptable as a mechanism test, not the final backend. Gate: tests pass and demonstrate isolation/version consistency; record limitations.
2. E002 benchmark real backends: Wasmtime fast/optimized configurations, grouping sizes and module counts (10/100/1000+), warmed/cold compile and instantiate/dispatch overhead. Compare tuned incremental Rust (including faster backends if available), Go and interpreters; same tasks and hardware, report distributions/p50/p95/p99 and memory. Gate: quantify bottlenecks before choosing runtime/ABI.
3. E003 minimal typed IR candidates vs WAT and familiar languages. Only implement syntax/validation/lowering needed for benchmark. Blind acceptance tests, randomized task order, multiple repetitions/model families; measure total tokens, latency, success, cost. Gate: decide whether custom IR adds value.
4. E004 project graph, immutable CAS and semantic API: explicit cache keys, invalidation tests, dependency impact, reproducibility. Compare file-based workflow to structured API with same task and model.
5. E005 contracts/evidence: typed pre/postconditions, independent property tests, bounded SMT and certificate checking; include intentionally weak specs, invalid proofs, changed assumptions; evaluate verification cost vs benefit.
6. E006 multi-agent snapshots, compare-and-swap publication, isolated workers, merge and state/schema evolution; adversarial tests for races, failures and rollback.
7. E007 production backend: optimized artifacts, grouping/inlining, compatibility, perf/size and evidence provenance; evaluate release slowdown and operational cost.
8. E008 optional direct native synthesis: compare with deterministic cheap lowering on equal tasks and safety; require independent machine-code validation/proofs. Do not pursue unless evidence supports it.

Progress (2026-12-05): E001–E004 have prototypes in open PRs #1–#4. E005–E007, an H4 API and transactional state work (labeled E008a/b there, unrelated to item 8 above) were prototyped in stacked PRs #5–#16 before the E003 gate was decided; they are parked as reference spikes. The E003 gate is undecided because no model trial has run. See status.md.

## E000 — baseline agent edit loop

Question: in a conventional agent loop on familiar languages, what share of wall-clock time, tokens and cost per accepted change is inference and context, and what share is build, type-check, test and repair? This bounds what H1 (faster preparation) and H2/H4 (fewer tokens, repairs and context) can contribute to R1/R2.

Design: 20–30 small realistic changes (bug fix, small feature, refactor touching 1–3 functions) in two small existing projects, one Rust (cargo, incremental debug build) and one TypeScript (type-check plus test runner). Each change has hidden acceptance tests written independently of the model. Report project size (lines, dependency count); small projects understate build time, so add one medium Rust project as a sensitivity check if feasible. Use an existing open-source agent harness, or a minimal loop around the E003 driver with file read/write, build and test tools; do not build a new agent framework. Same models as E003b, fixed sampling settings, at least 3 repetitions per task, randomized order.

Record per step: timestamps of each model call and tool call; input, output and cached tokens; build/type-check and test durations; repair iterations; outcome on hidden tests; cost. Commit raw logs.

Metric: S = (build + type-check + test + activation wall time) / (total wall time) per accepted change, per language. Tokens, repairs and cost per accepted change become the familiar-language baseline for E003b.

Decision (thresholds proposed 2026-12-05; the owner confirms or edits them before data collection):
- Median S below 10% in both languages: preparation latency is not a material R1 bottleneck. Deprioritize H1 runtime and backend work (E007/E008); focus on tokens, repairs and context (H2/H4).
- Median S at least 30% in at least one language: H1 remains a priority; next, an end-to-end comparison in which the agent edits replaceable Wasm components.
- Otherwise: H1 stays secondary; no further runtime work until E003b is decided.

## E003b — model trials (gate for a custom IR)

Prerequisites: PR #3 merged with its review fixes (Wasm execution time limit, candidate timeout reported as `rejected` with a repair round; input and output tokens reported separately) and model access (below).

Design: existing formats only (Rust, WAT, AIR, JSON) and the existing driver and judge. Existing 15 tasks plus additional tasks with branches and helper calls only where the existing AIR can already express them; record inexpressible tasks as a limitation rather than extending the language before this gate. At least two model families, at least one open-weight model served locally (R8). At least 3 repetitions per task, format and model, in randomized paired order; equal repair budgets; secret holdout seed.

Primary metrics: total tokens per accepted task (input + output, including repairs and grammar/prompt overhead; cached input reported separately) and accepted-task fraction on holdout. Secondary: wall time, cost and repairs per accepted task. Report 95% paired bootstrap confidence intervals over tasks.

Decision (thresholds proposed 2026-12-05; the owner confirms or edits them before trials):
- Continue a custom IR only if, for at least two model families, AIR or JSON uses at least 30% fewer total tokens per accepted task than the better of Rust and WAT (the stretch target in docs/requirements.md), and the lower 95% bound of its accepted-fraction difference is above −5 percentage points.
- Otherwise stop custom-IR work and pivot to agent-native tooling around an existing language or representation: structured context (H4), fast incremental preparation if E000 shows it matters (H1) and verification evidence (H3), reusing the E001/E004/E006 prototypes. If WAT is competitive with Rust, consider Wasm text as the agent-facing representation.

## Model access (owner decision, blocking)

E000 and E003b need a model endpoint; none has been available so far. Options: (a) an owner-provided API key for hosted models, kept as a GitHub Actions secret or used in local runs, with a spending cap; (b) an open-weight model behind an OpenAI-compatible server on owner-controlled hardware; (c) a small CPU-only model in CI, acceptable for pipeline smoke tests only, never as evidence. Until access exists, sessions may prepare trial plans, task sets and the prerequisite fixes, then stop and report the blocker; they do not start new infrastructure in the meantime.

## Measurement

Total task time = context + inference + verification + lowering/codegen + linking/activation + tests + repair overhead (avoid double-counting). Report accepted-task fraction and total cost per accepted task, not only speed of successful samples. Separate local engine microbenchmarks from full agent task benchmarks. Capture tool versions, CPU/OS, input size, seed, warmup, sample count, p50/p95, raw results, checksums; retain failed trials. Test release runtime separately on representative workloads. No extrapolation from tiny Wasm arithmetic to production services.

## Current priority

Updated 2026-12-05; replaces "E001".

1. Fix the review items on #1, #3 and #4 and rerun #2 with eager-compilation labeling; merge each only with owner authorization.
2. Owner decisions: model access, and confirmation of the E000 and E003b thresholds above.
3. E000 and E003b. They share the model setup and may run in either order; record each decision in status.md separately.

Infrastructure freeze: until both decisions are recorded, add no new stores, IRs, APIs, protocols or backends. Parked PRs #5–#16 are not extended. E005–E008 and H4 work resume only when a recorded decision calls for them.
