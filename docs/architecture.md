# Proposed architecture (subject to experiments)

## Representations

1. Specification language: explicit types, API, pre/postconditions, invariants, effects/capabilities and state schemas. Example: binary_search requires sorted input, returns an in-bounds matching index or None iff absent, read-only borrow, no effects.
2. Agent IR: typed structured SSA-like form, explicit control/data flow, compact collection primitives, explicit effects and ownership/resources, few equivalent spellings, deterministic canonical encoding, safe subset without UB; avoid macros, complex inference, implicit coercions and overloading. Compare WAT and familiar languages before designing a new grammar.
3. Executable representation: WebAssembly first; native code and proof-carrying machine code later if justified. Do not equate Wasm validation with application correctness.

## Verification levels

V0 structure; V1 types/control flow/defined operation semantics; V2 interfaces/effects/capability compatibility; V3 contracts and certificates or bounded SMT; V4 unit/property/differential tests; V5 integration, performance and optional stronger formal proof. V0–V2 mandatory; higher gates policy-dependent. Diagnostics are structured, include component ID, violated property and counterexample where available. Proof search is outside the trusted checker where practical. Trusted base includes verifier, runtime/backend, host and specification semantics. Verify lowering or treat it as trusted. Cache evidence with all assumptions and tool versions.

## Runtime

Stable symbol IDs, update groups of functions, dispatch through an indirection boundary in development. Immutable snapshots hold resolved implementations and dependency identities. Stage/validate full update, pin requests/tests to snapshots, atomic publication with compare-and-swap; retain old snapshot until no readers. Failed staging cannot change active state. Rollback reactivates a compatible old snapshot, does not reverse database/network effects. Separate managed state and versioned schema from replaceable code; migrate explicitly. Start with pure functions and fixed signatures before state, threads and external effects.

Development: cheap per-component compilation and no cross-boundary inlining. Production: profile-guided grouping, optimized code generation and direct calls/inlining where possible; preserve required guarantees. Measure dispatch, instantiation, cache, memory and FFI overhead.

## SDK

Provider-neutral CLI, JSON-RPC/API, optional MCP adapter. Operations: inspect, semantic search, dependencies, impact, implement/propose, verify, test, compare, activate candidate, publish, rollback, fork. Structured errors. Deterministic minimal context packages: current implementation, relevant contracts and dependency interfaces, tests, prior counterexamples, architecture constraints. Stable ordering for prompt cache; report tokens on cache hit/miss. Version-aware optimistic concurrency; semantic merge only where compatible, not automatic conflicting changes.

## Storage and infrastructure

Local daemon (eventually Rust candidate), SQLite index and local content-addressed store; Git authoritative for canonical text IR/specs/tests/manifest. Content keys include implementation/interface/contract/dependency assumptions, IR/toolchain/verifier versions, target, flags and policy; test keys include fixture and environment inputs. Remote S3-compatible CAS and isolated workers optional; authenticated artifacts, tenant isolation, provenance and reproducibility. OpenTelemetry candidate. No remote service required initially.

Candidate backend: Wasmtime with Winch for fast compilation and Cranelift for optimized code; WIT/Component Model and WASI for stable boundaries and host resources, Z3 for constrained obligations, Lean or small proof checker for certificates. These are candidates, not dependencies committed to. A function-per-module may be too costly; benchmark grouping. Wasm engine support for hot replacement/tiering must be measured, not assumed. Native code generation is optional future research.

## Security

No arbitrary untrusted modules until capability restrictions, resource budgets and sandbox policy are implemented/tested. Validate imports and exports, isolate host resources and test side effects. Keep credentials outside model-generated code. Record artifact hashes, snapshot IDs and test outcomes. Separate policy/spec edits from implementation edits. No claims of full functional correctness from type checking or passing tests.
