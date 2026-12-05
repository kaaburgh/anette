# E006a — Durable publication and competing processes

Stacked on E005: real verified affine programs, not fake evidence flags. Node 22.16's experimental node:sqlite, SQLite WAL + synchronous FULL, immutable DiskCAS blobs.

Prepare candidate outside the write transaction: immutable manifest contains all component contracts, implementations, tests and certificates under a versioned policy. Replay every proof and independent test with ProofProject; persist canonical manifest to CAS via fsync/no-clobber publication; issue private-branded in-process candidate. Stage permits only implementation and certificate changes. On publish, check blob digest, BEGIN IMMEDIATE, check exact base generation, insert immutable revision and update head in one SQLite transaction, COMMIT. Concurrent writers serialize; stale base loses with explicit Conflict. Rollback replays older verified manifest and creates a fresh generation (no ABA). Old pins keep replayed interpreter/revision. Restart loads pinned generation, verifies CAS content and replays all evidence; fail closed on corruption or policy mismatch. Candidate handles cannot be serialized or forged; workers independently prepare. Crashes can leave unreachable blobs; never publish missing blobs.

Trust model: trusted local filesystem, SQLite and publisher, no hostile DB modifications, no authenticated remote agent API or OS sandbox. Schema v1, no migration, no stateful programs/external effects. Full manifest stored each revision, full replay on stage/pin/rollback, no durable selective evidence reuse yet; deliberately a conservative correctness reference. SQLite durability depends on filesystem/OS honoring sync semantics. SIGKILL tests process crash, not simulated power loss or disk failure. Fault hook is trusted test-only seam inside actual transaction. No arbitrary untrusted JS/native execution.

Reproduce:

    node --test experiments/e006/durable.test.mjs
    node experiments/e006/bench.mjs > e006-results.jsonl

Tests: persistent reopen, pins, rollback generations, rejected/stale/forged candidates, corrupted content, two independent process publishers with same base, SIGKILL before publication, inside actual SQL transaction and after COMMIT, injected exception rollback. Bench 100/1k components; 3 warmups/15 unique edits, pin+full replay, prepare+full replay/CAS and commit timed separately. Raw results from CI pending.

Next: disjoint-change rebase with full post-merge re-verification and explicit conflict policy; durable incremental node/manifest tree and trusted evidence receipts (not arbitrary cached verdicts); state schema migration with external effects deferred. Compare durability overhead against E005 in-memory prototype. No general production implementation claim.
## E006b — explicit rebase
A stale implementation candidate can be explicitly rebased onto a pinned newer revision. Three-way comparison includes each component's implementation and certificate. Any overlap is a conflict even if the implementations happen to be semantically equivalent. Static requirements, tests and topology must match exactly across all three manifests; a mismatch requires explicit migration. Disjoint edits are applied to the new base and all proofs/tests are replayed. Rebase is a new candidate, not publication; its generation is checked again. After rollback, explicit rebase may be possible even when old content identity reappears, but old candidate handles remain stale. Two added tests cover actual merged manifest contents, pinned execution, overlap, ABA and stale rebase.
