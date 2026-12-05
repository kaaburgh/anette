# E006g status

Implemented independent per-component Wasm import lowering/checking, persistent artifact refs, immutable affected closure linking, actual executable tests, cold validation and atomic Merkle publication. Distinct policy v3. CI/benchmark pending. Warm trust model unchanged from E006d, no real model trial or memory-aware language integration. Next: check evidence, measure guest call cost/large affected closure, integrate slice/control-flow and SIMD pilot into verified graph. No final backend choice.

## E006g evidence
[CI 47505944846](https://github.com/kaaburgh/anette/actions/runs/47505944846), tested commit 9e659059e831c2b62c952cbc90dd7aee6ff5309d, job 145630120651: 89/89 cumulative tests passed, including 9 component gate groups. AMD EPYC 7763, Node 22.16, three warmups/eight measured edits. Each edit changes one implementation, affects 100 transitive test nodes, compiles one module, links 100 modules and runs 300 actual executable tests.

| components | ungated p50 ms | full release p50 ms | component p50 ms | full release new bytes | component new bytes | component cold replay ms |
|---:|---:|---:|---:|---:|---:|---:|
|100|13.532|15.741|14.635|5252|2194|43.023|
|1000|14.410|35.147|15.467|37028|2730|305.229|
|10000|14.875|192.139|16.529|351835|3445|2947.301|

At 10k, ~11.62x speedup over full release gate; full release cold replay 2132.482 ms. Sparse latency remains near ungated baseline. Logical payload bytes, not physical DB/WAL writes. Eight samples are insufficient for robust tail estimates. Both metadata and executable preparation are now sparse for this fixed pure graph; dense affected closure still costs proportional work. Cold recovery is more expensive due to separate compilation/linking; no persistent compiled-machine-code cache. No claim about broad native throughput, general memory safety or real model efficiency.

Next: combine typed slice/control-flow/SIMD pilot with verified graph and component gate, enforce a distinct policy, then compose slice operations with fixed typed dataflow; measure actual changed-node and memory/copy costs. Keep full release path as affine baseline.
