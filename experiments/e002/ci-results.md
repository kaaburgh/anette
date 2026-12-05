# E002 comparative CI evidence — historical lazy V8 configuration

**Superseded for cross-engine latency comparisons:** V8 in this run compiled function bodies lazily; Wasmtime compiled eagerly. Do not interpret the ratios below as like-for-like eager compilation. See review rerun in README.

2026-12-05, source commit 120b8a2614994c1c210d59d5ec37c595c2f79dc7.
[Workflow run 47462192691](https://github.com/kaaburgh/anette/actions/runs/47462192691). Both jobs completed successfully. Raw samples and toolchain/environment records uploaded as e002-native and e002-engines artifacts. Summaries below transcribed from CI logs. Both runners report AMD EPYC 9V74, Rust 1.100.1, Node 22.16.0; the two jobs are different machines, so compare engines within engines job and native builds against V8 within native job. No claim of controlled bare-metal equivalence.

## Engines job (145490183272)

Milliseconds, initial load / ready p50 / ready p95. 100 measured edits each. No cache; both Wasmtime backends from 36.0.23.

| n | g | V8 initial / p50 / p95 | Winch initial / p50 / p95 | Cranelift initial / p50 / p95 |
|---:|---:|---:|---:|---:|
|10|1|0.417 / 0.035 / 0.047|3.055 / 0.225 / 0.253|2.886 / 0.231 / 0.254|
|100|1|4.548 / 0.046 / 0.058|22.278 / 0.216 / 0.243|23.514 / 0.229 / 0.258|
|100|10|0.707 / 0.091 / 0.115|7.294 / 0.647 / 0.687|8.488 / 0.775 / 0.813|
|1000|1|37.389 / 0.052 / 0.062|217.341 / 0.227 / 0.261|226.001 / 0.238 / 0.262|
|1000|10|7.359 / 0.104 / 0.129|65.133 / 0.651 / 0.692|77.265 / 0.778 / 0.804|
|1000|100|1.827 / 0.209 / 0.242|47.763 / 4.653 / 4.805|61.066 / 6.036 / 6.152|

At n=1000,g=10, RSS delta V8 4.87 MiB, Winch 9.05 MiB, Cranelift 8.23 MiB; direct / host-mediated call p50 V8 5.9/20.5 ns, Winch 20.1/58.0 ns, Cranelift 21.1/59.3 ns. These include different language embedding boundaries, not guest-only code performance. Store retention policies differ. Ready excludes first calls; lazy compilation must be considered (see raw firstChecksMs).

## Native job (145490183017)

Write + build (native) / stage + activate (V8) milliseconds. p50 / p95. Native 10 samples per condition, p95 is max; V8 100.

| n | g | V8 p50 / p95 | Go p50 / p95 | Rust p50 / p95 |
|---:|---:|---:|---:|---:|
|10|1|0.035 / 0.049|111.887 / 115.609|96.458 / 309.131|
|100|1|0.048 / 0.063|132.958 / 136.504|98.842 / 101.347|
|100|10|0.081 / 0.191|124.230 / 127.309|81.405 / 83.038|
|1000|1|0.040 / 0.059|291.908 / 297.300|200.578 / 566.904|
|1000|10|0.099 / 0.146|219.199 / 225.399|138.365 / 467.552|
|1000|100|0.205 / 0.247|210.408 / 216.703|120.087 / 121.949|

For 1000/10, conventional incremental Rust build p50 ~138 ms versus V8 ready p50 ~0.099 ms in this job. This is a microbenchmark of preparation under different boundaries, not an end-to-end task speedup. Go uses a single package, Rust a single crate; no optimized multi-crate partitioning or fast alternate Rust backend. V8/Wasmtime receive prebuilt fixtures while native controls write source. No LLM inference or application correctness tests.

## Decision

Hypothesis H1 receives initial evidence for the local mechanism and preparation latency. Physical grouping is a performance policy, not a semantic identity. Winch is only modestly faster than Cranelift for this workload (100-function ready p50 4.653 vs 6.036 ms). V8 faster for tiny Wasm fixtures in measured configuration; this does not select a production engine. Continue backend tuning in later representative workloads. E003 representation/agent efficiency can proceed in parallel; no runtime/ABI lock-in.
