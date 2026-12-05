# E006g — Incremental component executable gate

Stacked on #11. Opt-in schema/policy v3 (`executable:'components'`). Each verified affine node is lowered to one Wasm module with statically typed imports for its declared callees. Independent binary reader validates exact module structure, dependency names/signatures/indices and instructions. Actual engine compilation and instantiation are mandatory. Artifact object binds backend version, real codegen key, binary SHA-256 and exact bytes; its hash is referenced by the corresponding Merkle leaf. No new release bundle on edit. New objects and semantic root are committed atomically with the revision/head. Cold recovery reconstructs proof/test evidence, validates each stored binary and links all nodes, runs all executable acceptance examples. Warm path trusts immutable base objects already validated, like E006d; corruption of untouched descendants is discovered on full audit/restart, not necessarily before next publication.

Immutable in-memory balanced tree stores linked functions and compiled modules. Affected test footprint is computed by E004 (all transitive implementation dependencies); only affected nodes are linked and acceptance-tested; unchanged module bytes reused by codegen key. Direct Wasm imports bind actual callee function for that revision, no mutable table or per-call host dispatcher. Old pins retain their linked functions. Fixed topology/interfaces/contracts only. All calls are pure, static and acyclic. Exact cost and depth summaries recomputed across affected closure, with limits 100000 operations and 128 frames, no arbitrary native execution. Runtime resources still depend on engine/host; no formal lowering proof, security sandbox, global runtime swap, hard memory limit or explicit pin lifetime. Old pins/proposals keep references until GC. No persistent translation receipts; every cold binary is revalidated.

Benchmark: same-run ungated / full-release gate / component gate, 100/1k/10k components, one edited leaf, 100 affected caller/test components, 300 executable test cases. 3 warmups/8 measured edits, logical new payload bytes not physical disk writes. Cold replay separately measured. No inference or general workload. Tests include same-revision linking, no-op dedup, old pins, rollback, cold reopen, wrong valid executable with forged matching codegen key, process crashes and concurrent publication. No migration from v1/v2. No memory-aware IR yet.

Reproduce with Node 22.16:
    node --test experiments/e006g/*.test.mjs
    node experiments/e006g/bench.mjs

CI pending.
