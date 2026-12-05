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

## E007g: disjoint writable output slices

A map/filter program has typed keep and value expressions (no accumulator). Input and output have disjoint fixed regions in private 8-page memory. Output count is bounded by the number of input elements already processed, so each store writes only within the output capacity. The independent binary checker verifies the exact guard, load, store address/offset, conditional store and output-count increment. Host wrapper copies input and returns only a copied initialized output prefix. It is not a general borrow checker, zero-copy pipeline, mutable shared memory or effect system. Composition with a verified reduction uses copying between instances. Five new test groups cover full-capacity output, input preservation, stable order, stale output hiding and engine-valid maliciously altered store offsets/counts.

## E007h: distinguish scalar lowering from Wasm target limitations

Same Rust kernel source now used for native and Rust-to-Wasm controls. Native default CPU and target-cpu=native, Wasm with explicit -simd128 and +simd128; all optimized with -O. Baseline Rust Wasm uses one private static input array (trusted fixture with unsafe raw slice construction), not verified Anette code. Runner checks memory range, no imports, independent oracle boundary cases and identical timed checksums. Compare same sample sizes and resident data; Rust Wasm match dispatch adds a small boundary overhead, so large arrays are most informative. LLVM IR stored to inspect vectorization evidence. This is a comparator, not a proposed slow compiler on the development hot path. CI pending.

## E007i: direct SIMD without LLVM
The direct SIMD backend recognizes exactly two typed reduction shapes. Four vector accumulators process groups of 16 elements, horizontal sum combines lanes, scalar tail handles any remainder. Wrapping addition is associative modulo 2^32; signed comparisons yield all-one or zero vector lanes, subtraction adds the count. The bounded length guard and loop condition prove the full vector load remains inside initialized input; the independent checker decodes actual SIMD opcodes, immediates, locals, strides and tail. This is a trusted algebraic specialization with differential evidence, not a general optimization proof. See [SIMD binary encoding](https://github.com/WebAssembly/simd/blob/main/proposals/simd/BinarySIMD.md). No floating-point reassociation, general vectorizer or native backend. Unknown patterns are rejected, not optimized. Tests and benchmark submitted to CI.
