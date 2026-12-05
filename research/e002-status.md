# E002 progress (2026-12-05)

E001 CI passed on run 47461020446; PR #1 remains unmerged and unreviewed. E002 is independent PR #2. Initial comparative experiment complete: V8, Winch, Cranelift, Rust and Go controls measured; both CI jobs succeeded in run 47462192691. E002b local direct table dispatch, body-size sweep and interpreter controls executed; repeat CI added. See experiments/e002/README.md, ci-results.md and dispatch-results.md. No production backend/ABI selected.

Provisional decisions: separate logical function/verification identity from physical grouping; evaluate guest-side table dispatch; retain interpreter and JIT candidates. Initial H1 support only; no end-to-end agent-task result. Remaining E002 follow-ups (not blockers to E003): representative data/control-flow workload, tuned multi-package/crate and alternative Rust backends, guest table in Wasmtime, reclamation and concurrent version pinning, controlled multi-run samples.

Next priority E003: compare candidate IR representation against WAT and familiar languages. Build correctness harness/corpus first, then independent model trials. Do not claim token/quality savings from hand-authored code alone. Check open PRs for the latest research status while main's initial roadmap remains unmerged.
