# E002b — Guest table dispatch, body size and interpreter control (historical lazy V8 configuration)

These grouping results used lazy compilation. The corrected eager/lazy rerun is tracked in README; old ready values are not eager code-generation timings.

Local run 2026-12-05, Node 22.16.0 / V8, AMD EPYC 9V74, Linux 6.18.64 x64. Script blob 088a3ec30e01fee7879058eabb7434902fe448df. Reproduce: node experiments/e002/dispatch.mjs > dispatch.jsonl. Every measured result checked against independent arithmetic reference; 3 dispatch + 9 grouping configurations completed. CI repeats and uploads raw data.

## Direct guest call versus boundaries

The same arithmetic loop runs *inside* Wasm for static, table and host call modes. Static calls same-module leaf, table uses cross-module call_indirect, host invokes a JS array of Wasm leaf exports. The table keeps old and new implementations in distinct slots; the test verifies both version results. JS direct arithmetic and generic opcode interpreter (validated three-op sequence) are controls. 500k iterations per batch, 7 batches, 10k warmup before each measurement, rotated mode order. ns per call, p50:

| rounds per leaf | static Wasm | guest table | host dispatch | JS | opcode interpreter |
|---:|---:|---:|---:|---:|---:|
|1|1.70|2.75|8.48|2.23|11.22|
|16|22.53|22.19|23.89|24.19|179.82|
|128|180.73|178.56|182.82|197.55|1454.14|

No reliable evidence of table outperforming static when differences are small. Tiny leaf overhead is materially lower with guest table than host dispatch; arithmetic work dominates at 16/128 rounds. Static and table optimizations may be different; V8 tiering is uncontrolled. Guest table slots are not a complete snapshot layout or capability mechanism; no reclamation, multi-threading or multi-signature compatibility tests. Do not equate this with the Wasmtime host-boundary measurements in E002.

## Grouping and body size

1000 functions, group sizes 1/10/100, 10 warmups and 50 measured edits. Each leaf uses 1/16/128 rounds of XOR/mul/add with changing constants (not real application complexity). Raw modules and interpreted programs generated before timing. Initial load excludes first calls; ready includes validation, compilation/instantiation and shallow-copy activation. Check touches every changed-group export (may induce lazy compilation). Interpreter ready validates bytecode and copies 1000 function references; check only changed leaf. No claim of equivalent group-check work.

| rounds | group | initial ms | ready p95 ms | ready + checks p95 ms | interpreter ready p95 ms |
|---:|---:|---:|---:|---:|---:|
|1|1|65.358|0.122|0.141|0.0050|
|1|10|9.468|0.177|0.249|0.0026|
|1|100|2.043|0.326|0.658|0.0039|
|16|1|93.931|0.043|0.066|0.0010|
|16|10|10.781|0.197|0.266|0.0018|
|16|100|2.521|0.514|1.088|0.0026|
|128|1|107.153|0.161|0.218|0.0024|
|128|10|24.391|0.353|0.738|0.0027|
|128|100|4.028|1.173|3.227|0.0044|

Even with larger bodies, grouping reduces load but increases edit latency. First checks matter; at 128 rounds and g=100 p95 increases from 1.173 to 3.227 ms. An interpreter gives very cheap candidate activation and worse hot throughput in this microbenchmark. Include interpreter in E003/E007 comparisons; a tiered interpret-then-compile strategy is a hypothesis, not a selected design.

## Decision

A guest-side table (or another low-overhead indirection mechanism) is a promising ABI candidate. Pin a generation/slot range per logical snapshot; only reclaim after readers release. Do not lock ABI before checking Wasmtime guest table, signature sets, state sharing and resource isolation. E003 can start while those remain follow-ups.
