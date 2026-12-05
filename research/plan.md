# Research protocol and roadmap

## Method

Hypothesis-driven vertical slices, not a long speculative language implementation. Each experiment has a question, alternatives, baseline, predeclared metrics, reproducible command, environment metadata, raw samples or summaries, limitations and a decision. Record negative results. Keep docs/requirements distinct from measured findings. Use small reviewable PRs; no merge until tests and evidence reviewed. Keep status current; subsequent sessions start from this file and status.md. Avoid citing unverified prior brainstorming as literature.

## Hypotheses

- H1: independently replaceable executable components reduce warm local edit-to-test latency without rebuilds of unchanged callers.
- H2: LLMs generate compact IR with fewer total tokens/repairs than familiar source or WAT. Test on identical held-out tasks; equal models, budgets and acceptance tests; record cache, failures, retries, cost and sampling variation.
- H3: composition of local proof/verification artifacts scales with affected dependency frontier rather than full graph, conditional on complete assumptions. Compare global and incremental validation; invalidate changed contracts, verifier policy and dependency proofs correctly.
- H4: structured graph tools/context reduce agent cost and latency vs ordinary file/terminal access, with same representations and tasks.

## Sequence / gates

1. E001 runtime feasibility: pure i32 functions, one stable caller, real Wasm modules, versioned snapshots, valid and invalid update, rollback, old reader and no caller recompilation. Measure compilation/activation independently; no new language. A minimal dependency-free Node WebAssembly spike is acceptable as a mechanism test, not the final backend. Gate: tests pass and demonstrate isolation/version consistency; record limitations.
2. E002 benchmark real backends: Wasmtime fast/optimized configurations, grouping sizes and module counts (10/100/1000+), warmed/cold compile and instantiate/dispatch overhead. Compare tuned incremental Rust (including faster backends if available), Go and interpreters; same tasks and hardware, report distributions/p50/p95/p99 and memory. Gate: quantify bottlenecks before choosing runtime/ABI.
3. E003 minimal typed IR candidates vs WAT and familiar languages. Only implement syntax/validation/lowering needed for benchmark. Blind acceptance tests, randomized task order, multiple repetitions/model families; measure total tokens, latency, success, cost. Gate: decide whether custom IR adds value.
4. E004 project graph, immutable CAS and semantic API: explicit cache keys, invalidation tests, dependency impact, reproducibility. Compare file-based workflow to structured API with same task and model.
5. E005 contracts/evidence: typed pre/postconditions, independent property tests, bounded SMT and certificate checking; include intentionally weak specs, invalid proofs, changed assumptions; evaluate verification cost vs benefit.
6. E006 multi-agent snapshots, compare-and-swap publication, isolated workers, merge and state/schema evolution; adversarial tests for races, failures and rollback.
7. E007 production backend: optimized artifacts, grouping/inlining, compatibility, perf/size and evidence provenance; evaluate release slowdown and operational cost.
8. E008 optional direct native synthesis: compare with deterministic cheap lowering on equal tasks and safety; require independent machine-code validation/proofs. Do not pursue unless evidence supports it.

## Measurement

Total task time = context + inference + verification + lowering/codegen + linking/activation + tests + repair overhead (avoid double-counting). Report accepted-task fraction and total cost per accepted task, not only speed of successful samples. Separate local engine microbenchmarks from full agent task benchmarks. Capture tool versions, CPU/OS, input size, seed, warmup, sample count, p50/p95, raw results, checksums; retain failed trials. Test release runtime separately on representative workloads. No extrapolation from tiny Wasm arithmetic to production services.

## Current priority

E001. Start with the smallest reproducible runnable artifact and tests. Do not implement custom language, SMT, cloud infra, or arbitrary Wasm loading before E001.
