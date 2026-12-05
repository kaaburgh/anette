# E007f progress

Stacked on E007e PR #7 (58 tests passed). Separate read-only bounded i32 slice reduction pilot, typed conditional expressions, deterministic Wasm lowering with fixed guest-side loop/memory bounds and independent binary translation checker. Six tasks and independent oracles, same-machine optimized Rust comparison submitted to CI. No actual model trial, full memory/ownership semantics, formal functional verification or durable integration of this IR. Next: inspect evidence, then bounded writable slices and composition; persistent Merkle manifests remain a separate priority.

## E007f CI evidence
[47502920960](https://github.com/kaaburgh/anette/actions/runs/47502920960), commit 7d984ab98b3a222bb57420319911b9f3a70a6b59, job 145620746167: five tests passed, 1260 oracle comparisons. 18 native/Wasm benchmark checksum pairs agree. At n=65536, Wasm/Rust median ns per element: sum .597/.045, count .890/.182, max .530/.173, hash 1.777/1.760, filtered_energy .863/.231, weighted_sum .660/.246. Scalar Wasm misses <=20% slowdown goal except hash; LLVM auto-vectorization is plausible, not yet verified by disassembly. Need optimized Wasm comparator before attributing to target. No model trials.
## E007g
Bounded stable filter/map with read-only input and exclusive disjoint output in fixed 8-page memory. Independent checker verifies store offset, output-count increment and length guard; loop invariant 0<=out<=idx<n<=CAP. No arbitrary pointers or mutable aliases. Composition uses host copy, not shared zero-copy memory. Tests submitted to CI.

E007g CI [47503099083](https://github.com/kaaburgh/anette/actions/runs/47503099083) succeeded. Added E007h Rust native (default/tuned CPU) vs same Rust kernels compiled to Wasm (scalar/SIMD) vs Anette scalar. Same-run checksum comparisons, LLVM IR artifacts; CI pending. This tests optimization opportunity, not final backend choice.
