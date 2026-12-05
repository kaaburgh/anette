# E007f — bounded read-only slices and control flow

A separate semantic pilot, not an extension of the affine proof language or a selected final IR. A pure reduction has a signed i32 initial accumulator and a typed expression over acc, item, idx and param. Wrapping arithmetic, explicit signed/unsigned comparisons and lazy conditionals. Fixed bounded iteration over a read-only i32 slice, capacity 65,536. No arbitrary memory access, write, pointer, allocation, recursion or effect. Guest validates unsigned length before reading; loop invariant 0 <= idx < n <= CAP gives aligned in-bounds loads; fixed four-page memory. Host owns input buffer and must supply initialized prefix. Raw guest export accepts a length, not an ownership token. No concurrent mutation of input is supported. Safety is by construction with an independent binary checker of actual memory, loop, guard and instructions; not a machine-checked proof of checker/engine or functional correctness. Type and size checks bound expression size, not actual latency.

Six representative kernels: sum, threshold count, max, rolling hash, conditional energy and weighted sum. Independent oracles use array methods or BigInt. Tests cover signed boundaries, zero and full capacity, invalid programs and engine-valid mutated binaries. No claims of complete backend-service coverage or integration into E005 publication.

Benchmark same deterministic input, parameters and checksums, resident data, repeated Wasm calls vs optimized native Rust on same CI runner. Includes JS/Wasm call boundary, excludes input copy and compilation, Rust black_box and indirect function call prevent hoisting. Large n amortizes boundary, but this is not pure guest-only measurement. Rust -O default CPU target, no target-cpu=native; possible vectorization differences. Seven measured batches after three warmups; median ns/element. No agent inference. CI pending.

Reproduce:
    node --test experiments/e007f/slice.test.mjs
    node experiments/e007f/bench.mjs > wasm.jsonl
    rustc -O experiments/e007f/native.rs -o /tmp/anette-native
    /tmp/anette-native > rust.jsonl
    python3 experiments/e007f/compare.py wasm.jsonl rust.jsonl

Next: control-flow/memory contract model, bounded writable slices with ownership/disjointness, multi-kernel composition, stronger guest-only measurement and fair optimized Wasm baseline. Do not select syntax or infer LLM efficiency.
