# E007f progress

Stacked on E007e PR #7 (58 tests passed). Separate read-only bounded i32 slice reduction pilot, typed conditional expressions, deterministic Wasm lowering with fixed guest-side loop/memory bounds and independent binary translation checker. Six tasks and independent oracles, same-machine optimized Rust comparison submitted to CI. No actual model trial, full memory/ownership semantics, formal functional verification or durable integration of this IR. Next: inspect evidence, then bounded writable slices and composition; persistent Merkle manifests remain a separate priority.

## E007f CI evidence
[47502920960](https://github.com/kaaburgh/anette/actions/runs/47502920960), commit 7d984ab98b3a222bb57420319911b9f3a70a6b59, job 145620746167: five tests passed, 1260 oracle comparisons. 18 native/Wasm benchmark checksum pairs agree. At n=65536, Wasm/Rust median ns per element: sum .597/.045, count .890/.182, max .530/.173, hash 1.777/1.760, filtered_energy .863/.231, weighted_sum .660/.246. Scalar Wasm misses <=20% slowdown goal except hash; LLVM auto-vectorization is plausible, not yet verified by disassembly. Need optimized Wasm comparator before attributing to target. No model trials.
## E007g
Bounded stable filter/map with read-only input and exclusive disjoint output in fixed 8-page memory. Independent checker verifies store offset, output-count increment and length guard; loop invariant 0<=out<=idx<n<=CAP. No arbitrary pointers or mutable aliases. Composition uses host copy, not shared zero-copy memory. Tests submitted to CI.

E007g CI [47503099083](https://github.com/kaaburgh/anette/actions/runs/47503099083) succeeded. Added E007h Rust native (default/tuned CPU) vs same Rust kernels compiled to Wasm (scalar/SIMD) vs Anette scalar. Same-run checksum comparisons, LLVM IR artifacts; CI pending. This tests optimization opportunity, not final backend choice.

## E007h CI evidence
[47503193207](https://github.com/kaaburgh/anette/actions/runs/47503193207), job 145621594303, commit a567df0e7d8d89c86573932d0df1b04db5b58985: ten test groups passed; all 18 checksum sets agree across five engines. At 65536 elements median ns/element (Anette scalar / native Rust default / native tuned / Rust Wasm scalar / Rust Wasm SIMD): sum .2517/.0633/.0204/.2561/.1293; count 1.3919/.1307/.0309/.3153/.1248; max .2659/.1924/.0202/.7577/.1233; hash 1.2478/1.2544/1.2620/1.2526/1.2481; filtered energy 1.5302/.1626/.0178/.3713/.1320; weighted sum .4944/.1696/.0206/.2941/.1251. SIMD substantially improves eligible kernels, but tuned native CPU remains much faster on vectorizable workloads. Raw and LLVM IR artifacts retained. No cross-run absolute comparisons.
## E007i direct SIMD specialization
Direct emitter for exactly recognized sum and signed threshold count, four independent v128 accumulators over 16-element blocks, scalar tail, independently checked vector load bounds, lane reduction, arithmetic and loop strides. No arbitrary reassociation or inference of algebraic laws from LLM claims. Modulo 2^32 addition is associative; count sums comparison masks negated per lane. Unknown patterns explicitly rejected. Same-process rotated scalar/SIMD benchmark and boundary tests pending CI.

## E007i evidence
[CI 47503420212](https://github.com/kaaburgh/anette/actions/runs/47503420212), commit 4cdd644e403c70f13647445f60ff7d7e37bcf374, job 145622279848: 13/13 test groups passed. Direct SIMD/scalar rotated same-process benchmark, ns/element (median of seven batches):
| task | n | scalar | direct SIMD | speedup |
|---|---:|---:|---:|---:|
|sum|256|.5478|.1561|3.51x|
|sum|4096|.3876|.0439|8.83x|
|sum|65536|.3849|.0480|8.03x|
|count|256|.5955|.1489|4.00x|
|count|4096|.5216|.0572|9.13x|
|count|65536|2.2070|.0555|39.75x|

Same runner separate baseline at 65536: Rust default/native-tuned/Rust-Wasm-SIMD sum .0438/.0454/.0970, count .1780/.1255/.1247 ns/element. These are tiny resident-data kernels; compare scalar/SIMD primarily within rotated benchmark, no broad performance claim. Different runner results vary materially; no claim that direct codegen generally outperforms LLVM. Evidence supports semantic library primitives with deterministic fast lowering, separately checked optimized patterns, scalar fallback, and avoiding arbitrary algebraic reassociation.

E007f–i initial memory/control-flow gate passed. No final language, full verifier, general memory ownership, or actual agent token trials. Next: structurally shared persistent manifests (E006d), independent of this branch; later integrate memory-aware IR into proof/test/executable gate and agent context benchmark. Preserve PR #8 open pending review.
