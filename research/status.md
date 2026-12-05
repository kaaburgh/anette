# Status

Updated 2026-12-05 after a review of experiment PRs #1–#10 and a roadmap redirect (this PR). PRs #11–#16 were opened during the review and have not been reviewed. Main still contains no experiment code; all experiment PRs are open and unmerged.

- Accepted working name: Anette (Agent-Native Environment for Typed, Transactional Execution).
- Proposed architecture: executable component graph, incremental verification and snapshot activation. Wasm-first; final backend and IR undecided.
- Local-first, evidence-driven experiments. Public repository; English documentation selected for potential collaboration. License not selected; do not assume one.
- Earlier conversation mentioned several recent research projects and numerical results. These are not treated as verified evidence in this repository; a separate related-work review should verify primary sources, dates and applicability before importing claims.

## Open experiment PRs

Evidence below is as reported by each PR from GitHub Actions runs (Node 22.16, hosted x64 runners). The review reran every PR's tests and selected benchmarks locally (Node 22.23.5, V8 12.4, Intel Xeon 2.1 GHz, Linux x64; not CI) and posted findings with impact/complexity ratings as a review on each PR. Detailed per-experiment status files live on the PR branches.

| Experiment | PR (base) | Reported evidence | Main review caveats (impact) |
|---|---|---|---|
| E001 snapshot runtime mechanism | #1 (main) | CI 47461020446; 4 tests; p95 stage + activate 0.197 ms | `rollback()` can activate a staged, never-published, stale candidate (Medium) |
| E002 V8 / Wasmtime / Go / Rust baselines | #2 (main) | CI 47462192691; 1000/10: incremental Rust build p50 ~138 ms vs V8 ready p50 ~0.099 ms | V8 "ready" excludes lazily compiled bodies; with `--no-wasm-lazy-compilation` V8 ready at 1000/100 is 2.6–3.3x higher locally, so V8 vs Wasmtime/native magnitudes are overstated, direction unchanged (Medium); `Cargo.lock` not committed (Medium) |
| E003a IR candidates, sandboxed judge, trial driver | #3 (main) | CI 47464255724; static o200k reference tokens Rust 432, AIR 434, JSON 596, WAT 1590 (flat) / 2425 (folded); **no model trial** (no endpoint available) | Non-terminating WAT candidate hangs the runner and ends as `judge_error` without repair, unlike Rust/AIR (High); input/output tokens must be reported separately (Medium) |
| E004 Merkle graph, CAS, incremental invalidation | #4 (main) | CI 47497993088; 100-node frontier 3.8–4.7 ms at 1k–50k nodes; 3000-node chain slower than fresh rebuild (144.8 vs 99.8 ms) | Eager per-node path hashing; also dominates E005 stage time (Medium) |
| E005 affine contracts, evidence-gated publication | #5 (#4) | CI 47498553901; 26 tests; ready p50 9.1–10.5 ms, stage 7.8–8.5 ms | The checker recomputes everything the "certificate" states; this measures cached deterministic analysis, not certificate checking (Medium) |
| E006 durable SQLite publication, crash tests, rebase | #6 (#5) | CI 47499171524; 39 tests | CI path filter misses imported E004/E005 code (Low); no correctness bug found |
| E007 verified IR→Wasm, executable gate | #7 (#6) | CI 47502550132; 58 tests | Changes E005/E006 contracts inside the E007 PR (Low–Medium) |
| E007f–i bounded slice IR, SIMD, Rust comparison | #8 (#7) | CI 47503420212; 13 test groups | Branchy `if` lowering: a `select` lowering is ~3.9x faster for `count` locally, so SIMD and Rust ratios are inflated (High); `run(n)` reads stale elements after a shorter `load()` (Medium); code is independent of #7 |
| E006d/e Merkle manifests, HMAC evidence receipts | #9 (#7) | CI 47504157811; 70 tests | Receipt version string maintained by hand (Medium); single-entry warm cache (Medium) |
| H4a JSON-lines agent API, context packages | #10 (#9) | CI 47504812108; 74 tests; no model usage | Alternating generations force a full replay on every call (local: ~300–580 ms vs 0.2–0.6 ms warm, 2000 components) (High); certificate format absent from context (Medium) |
| E006f, E006g, E007j, E007q, E008a, E008b (executable-gated Merkle publication, typed memory, persisted optimized artifacts, transactional state) | #11–#16, each stacked on the previous, #11 on #10 | Not reviewed | Continue the infrastructure line; the E008a/b names collide with plan item 8 (direct native synthesis) |

## Assessment

- H1 (replaceable executable components): mechanism supported by microbenchmarks (E001, E002, E004, E007); magnitudes need the E002 relabeling. Whether preparation latency matters for R1 is unknown, because no experiment has measured the share of an agent's edit loop spent outside inference.
- H2 (compact IR reduces tokens/repairs): untested. The only signal is static reference token counts, where AIR (434) is not smaller than Rust (432). Model trials were blocked by the absence of a model endpoint.
- H3 (local proof composition): E005 shows cached analysis results composing along the affected frontier; independent certificate checking has not been tested.
- H4 (structured context): API exists; no agent cost/latency comparison.
- Process: sixteen PRs, the longest chain twelve PRs deep (#4–#7, #9–#16), at least nine separate status files, raw data only in expiring CI artifacts, while the central hypothesis (H2) has no model evidence.

## Decision (proposed in this PR; takes effect when the owner merges it)

- Infrastructure freeze: no new subsystems (stores, IRs, APIs, protocols, backends) until the E000 and E003b gates in research/plan.md are decided.
- #1, #3 and #4: fix the review items, then merge with owner authorization. #3 carries the E003b trial driver and judge.
- #2: rerun with eager-compilation labeling, then merge with owner authorization.
- #5–#16: park as reference spikes. Do not extend them; review findings, where posted, stay recorded on the PRs. Revisit only if a gate result needs them.
- Model access is the blocking dependency for E000 and E003b and is an owner decision (see research/plan.md).

## Next

E000 baseline agent-loop breakdown, then E003b model trials, per research/plan.md "Current priority".

## Continuation after PR #17 (owner-directed research session)

The infrastructure freeze is being followed as the working direction; PR #17 is still unmerged and the proposed thresholds are not separately confirmed. Later infrastructure PRs #18/#20 are also parked; #19 is a CPU pipeline smoke only (12/12 trials completed, 0/12 strict public acceptance, envelope/truncation confounds), not H2 evidence. No new runtime or IR features.

Review prerequisite fixes:
- #1: published-only rollback regression test; CI 47532245857 (5/5).
- #2: explicit eager/lazy V8, exact original Cargo.lock committed, full CI 47532728701 succeeded; at 1000/100 same-run engine ready p50 eager .434 ms, lazy .209, Winch 4.834, Cranelift 6.023. Raw corrected data committed in #2. The native job has different runner; preparation-only, not an agent speedup.
- #3: bounded Wasm/Rust execution, timeout classified for repair, separated usage and extra seeded holdout probes, optional single-fence adapter retaining raw output. CI 47532713850 (14/14 reference tests and actual Docker timeout/repair/mock smoke). CPU #19 is not accepted as gate evidence.
- #4: batch Merkle path hashing, retained differential oracle, CI 47532256851 (16/16); 3k-chain update 107.766 vs full rebuild 121.941 ms on same runner; no further graph work.
- E000 corpus preparation: pinned existing semver/ufo, 20 tasks with independent controls. Both language jobs passed CI 47534090571: all 20 tasks validated with negative/positive controls, upstream baseline checks and reference feature/refactor suites. Initial Rust negative-control failure for r05 was corrected by adding a discriminating case. Raw evidence and exact dependency locks archived in experiments/e000/results/. No E000 model data collected. E003b also awaits owner decisions and representative model access. No merge authorization assumed.

- Raw prerequisite evidence for #1/#3/#4/#19 is archived in experiments/e001, e003 and e004 results directories on this branch, with runner-verified Git blob hashes. E002 evidence lives on #2. Historical artifacts are kept separate from later corrected runs. No merge or paid inference performed.

## Checkpoint: prerequisites completed; owner decisions block data collection

- #3 additionally has paired task-cluster bootstrap analysis (5,000 deterministic draws, input + output per accepted task, best Rust/WAT baseline per draw, acceptance-delta interval and explicit undefined draws). CI 47534215728: 18/18 tests and candidate-sandbox job passed. No model data implied by mock tests.
- E002 final committed-lock rerun CI 47533239149 passed. #1–#4 remain open for review and owner-authorized merge; #17 remains open. E000 corpus PR #21 is stacked directly on #17, not the parked infrastructure chain.
- At minimum the proposed E003b gate entails 15 tasks × 4 representations × 3 repetitions × 2 families = 360 candidate trials (up to 1,080 inference calls if two repairs are approved); E000 entails 20 tasks × 3 repetitions × 2 families = 120 agent runs. Additional task sets, retries or model families increase those numbers. No paid calls made. Confirm models, fixed budgets, secret holdout seed handling and thresholds before execution. Use an existing agent harness with isolated acceptance for E000, not a new framework. Public task fixtures are a pilot; medium-project sensitivity and fresh independent private cases remain outstanding.
- Decision gates still undecided. Do not resume runtime or custom-IR extensions on the strength of CI or static token counts.
