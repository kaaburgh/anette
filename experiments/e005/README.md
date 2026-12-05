# E005a — Compositional proof certificates and evidence-gated publication

Stacked on E004b to use its actual immutable snapshot and artifact keys. Not the final Anette IR, proof language or production runtime. E003 model trials remain pending; this is a deliberately small, independently tractable proof mechanism.

## Claim and trusted base

A program is a straight-line SSA list of checked signed i32 constant, addition, subtraction, scalar multiplication and statically declared pure calls. Parameters are i32 over closed intervals. Each contract specifies exact affine output (constant plus integer coefficients), and an output interval. No memory, I/O, arbitrary code, nonlinearity, branches, recursion or concurrency. A certificate lists claimed affine expressions for every operation.

The checker independently reconstructs each local affine step, checks certificate equality, exact min/max over the rectangular input domain, no i32 overflow for any intermediate, callee input range inclusion and substitution of the callee's declared exact affine relation. It checks final output relation/interval. Coefficient/operation bounds deliberately reject some otherwise valid programs. Straight-line finite semantics over the fixed acyclic graph; runtime has additional fuel/depth limits that are not proved sufficient. This is not a machine-checked proof of the checker itself. Soundness depends on its implementation, contract semantics, graph assumptions and interpreter; no Wasm lowering or arbitrary native execution.

A caller proof is conditional on actual implementations of callees satisfying their contracts. The trusted control plane caches successful local checks against E004's verification key. Publication checks every component's current proof and actual test result keys; a caller proof cache hit does not permit publication of an unproved callee. Trusted independent test examples are executed by a separate concrete BigInt interpreter, not by evaluating the claimed affine formula. A valid certificate may still prove the wrong requirement; independent tests can reject it. Test and proof caches are internal and not persistent; no external certificate verdict ingestion.

Implementation-only proposals cannot edit contracts/tests; explicit separate trusted requirement-change method exists. This is API separation, not an authorization boundary. Candidate handles are private-branded in memory; generation captured on staging, checked on publication, increases on rollback, avoids stale candidate ABA. Old published revisions remain pinned. Publication is synchronous single-process, not durable/concurrent, and rollback doesn't address external state (there is none).

## Reproduce

    node --test experiments/e005/project.test.mjs
    node experiments/e005/bench.mjs > e005-results.jsonl

Tests: handwritten certificates, equivalent implementation update and local proof reuse, invalid witness/postcondition, unproved callee despite cached caller proof, invalid precondition/overflow, explicit requirements update, proof of wrong intended behavior rejected by independent test, pinned old revision and ABA rollback. Concrete execution compared over all 101 integer inputs in a small composition.

Benchmark: initial local proof checking on 100/1k/10k independent components (unique implementations), one pending evidence scan; single component warmed 200 samples of stage + verification + actual test, each with a distinct equivalent implementation. Does not benchmark end-to-end multi-component publication. Initial proof checker is deterministic linear arithmetic (no expensive proof search); this is not evidence that general PCC proof generation/checking is cheap. Current pending/test scan is O(N log N), repeating before each test can be O(N^2); next experiment must eliminate it before scaling. Fixture certificates handmade or produced by deterministic helper; no actual model certificates. CI raw output pending.

## Next

E005b: incremental evidence closure and actual publish-cost benchmark; richer contracts/branches, independent proof-checker validation, optional solver certificates only where needed. Integrate with real execution backend or validate lowering before claiming executable proof. E006 needs durable publication generations, transaction recovery, multi-agent isolation and schema policy. H2/H4 actual model trials are still required; no endpoint configured here.
