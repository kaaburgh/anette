# E004 progress (2026-12-05)

E004a seven tests succeeded in CI 47464197078. E004b: persistent Merkle graph snapshots, fixed-topology reverse dependency invalidation, dependency-first multi-edit worklist, differential tests vs full recompute, durable byte CAS with no-clobber publication and corruption checking. New CI runs tests and benchmark (1k/10k/50k sparse-frontier and 3k chain); 15/15 tests passed; results below. See experiments/e004/incremental-design.md. Topology changes and environment updates currently rebuild. No production verifier, authorization, persistent snapshot transaction or agent-cost evidence yet.

E003 last CI succeeded (47464255724). Real model trials still outstanding; reference tokens o200k: IR 434, Rust 432, JSON 596, flat WAT 1590, folded WAT 2425. No IR selected. Next priority E005 compositional evidence and fail-closed publication, plus E004 follow-ups as needed. Keep experimental PRs separate; no self-merge.

## E004b evidence

CI run [47497993088](https://github.com/kaaburgh/anette/actions/runs/47497993088), commit de6054e1e841835689e0fc3cdd8b2bede74a161a, graph job 145605366765, all 15 tests passed. Raw JSONL and environment uploaded. Median elapsed ms, same edit, identical snapshot digest checked each run:

| nodes | affected | incremental | fresh construction |
|---:|---:|---:|---:|
|1000|100|3.849|32.656|
|10000|100|4.210|321.741|
|50000|100|4.701|1705.594|
|3000 (chain)|3000|144.836|99.810|

For sparse edits this supports graph-size-independent work except tree depth, and ~363x at 50k vs fresh same-algorithm graph construction. Chain worst case is ~1.45x slower than rebuilding; investigate threshold/fallback based on estimated affected frontier, not a universal speedup. Measurements exclude disk, actual codegen/proof/test, inference, topology updates and environment changes. Fixed topology, trusted POSIX directory CAS, no durable snapshot commit or production safety claim. Initial E004b gate passed. E005a will be a stacked PR based on this branch to exercise actual conditional proof evidence against artifact keys. H4 agent API trial remains pending.
