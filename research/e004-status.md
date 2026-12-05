# E004 progress (2026-12-05)

E004a seven tests succeeded in CI 47464197078. E004b: persistent Merkle graph snapshots, fixed-topology reverse dependency invalidation, dependency-first multi-edit worklist, differential tests vs full recompute, durable byte CAS with no-clobber publication and corruption checking. New CI runs tests and benchmark (1k/10k/50k sparse-frontier and 3k chain); results pending. See experiments/e004/incremental-design.md. Topology changes and environment updates currently rebuild. No production verifier, authorization, persistent snapshot transaction or agent-cost evidence yet.

E003 last CI succeeded (47464255724). Real model trials still outstanding; reference tokens o200k: IR 434, Rust 432, JSON 596, flat WAT 1590, folded WAT 2425. No IR selected. Next priority E005 compositional evidence and fail-closed publication, plus E004 follow-ups as needed. Keep experimental PRs separate; no self-merge.
