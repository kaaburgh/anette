# E007a — Verified IR to real executable Wasm

Connects E005 proof-checked straight-line i32 IR to two deterministic Wasm emitters. Backend accepts only genuinely published ProofProject revisions via a trusted adapter. No arbitrary Wasm or model-native machine code.

Development: one module per logical function, shared funcref table, immutable contiguous slot range per snapshot. Every function receives an internal base parameter; call_indirect passes the same base to its callee and selects base + stable symbol index. Cache by backend version, layout identity and real E004 codegen key; changed component compiled independently, old instances reused. Old slots never overwritten. Preparation still enumerates all components, recalculates resource cost, allocates O(N) slots per snapshot; no reclamation, no production hot-update promise. Release: standalone Wasm module, direct calls, no imports, full compile; engine chooses its own optimization tiers. Exported artifact requires host wrapper to enforce input preconditions. Runtime checks entry arguments; verified call preconditions, arithmetic bounds and exact affine contracts justify wrapping i32 instructions on allowed inputs. Static call-cost/depth checked against E005 interpreter budget. No state or effects.

Trusted base includes proof checker, deterministic emitter, layout/dispatch and engine. This is differential testing of lowering, not a formal proof of emitter or machine-code correctness. No claim that arbitrary programs are verified or that a native compiler is eliminated. Full runtime must support memory, effects, state, resource isolation, reclamation and ABI evolution.

Reproduce:

    node --test experiments/e007/wasm.test.mjs
    node experiments/e007/bench.mjs > e007-results.jsonl

Tests check two versions, unchanged caller/module digest, exactly one changed module compile, old slot preservation, direct-vs-indirect-vs-concrete interpreter output over all 101 inputs for 20 components, multi-arity calls, negative values, signed INT_MIN, invalid revision/precondition and table exhaustion. All changes preserve exact contract, so equivalent behavior is expected; module identities demonstrate changed executable and old pin. Benchmark 100/1k components, three warmups/20 edits, stage proof/test separate from Wasm prepare, development vs release, actual host API execution including precondition checks (not guest-only throughput or optimized native baseline). Raw CI pending.

Next: translation validation beyond differential tests, physical grouping and slot reclamation, optimized baseline on representative programs, state/effect model. E003 model trials still open; do not select final syntax/backend based on synthetic pilots.