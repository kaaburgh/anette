# E002 — Physical granularity and backend cost

Status: initial comparative CI completed successfully; see [CI results](ci-results.md). Additional local [dispatch/body-size/interpreter experiment](dispatch-results.md) completed. This PR is independent of E001 ([PR #1](https://github.com/kaaburgh/anette/pull/1)); E001 CI passed. No final backend selection yet.

## Question and method

Hold the logical function set constant while changing physical module granularity. Each function computes (x XOR constant) * 1664525 + 1013904223 modulo 2^32. Every initial function is checked; each edit changes exactly one function in the first module, recompiles/instantiates that group and swaps its reference in a shallow-copy dispatch table. Check changed and unchanged group exports after activation. All modules are trusted fixtures, not arbitrary guest input. No full language or proof system.

Six configurations (10/1,100/1,100/10,1000/1,1000/10,1000/100, where n=functions and g=functions per module). V8 and Wasmtime use identical bytes, 20 unique warmup edits and 100 measured edits, fresh process per configuration, no disk cache. Separate explicit validation from compilation (both engines may validate again), instantiation (includes export resolution), activation, and first calls/checks. Engine startup separate in Wasmtime; V8 process startup excluded. Capture initial load, RSS before/after, p50/p95/p99 and raw samples. Direct host-to-guest versus host-to-guest-to-host-to-guest call loops with equal checksum; this is boundary overhead, not production throughput. Seven batches of 200k calls. Wasmtime Store retains instances until drop; RSS end includes those old instances. V8 GC may reclaim them. Do not compare this as an equivalent retention policy.

Native controls: one Go package or Rust crate with grouped source files, dynamic function table preserving all functions, change one source file, normal warm go build / cargo build with incremental=true and opt-level=0. Measure file write + build/link, process startup + check separately, no-op build and first build. Standard libraries warmed by previous builds; first build is not a controlled cold-cache benchmark. Native 10 samples after two warmup (local quick five samples), so p95/p99 at small N are maxima. No optimization claims based on this control. Build and Wasm preparation differ in input form and publication boundary; do not call the ratio end-to-end agent-task speedup.

## Reproduce

    node experiments/e002/bench.mjs > v8.jsonl
    python3 experiments/e002/native.py go > go.jsonl
    python3 experiments/e002/native.py rust > rust.jsonl
    node experiments/e002/bench.mjs --emit fixtures
    cargo build --release --manifest-path experiments/e002/wasmtime/Cargo.toml
    experiments/e002/wasmtime/target/release/e002-wasmtime winch fixtures 1000 10
    experiments/e002/wasmtime/target/release/e002-wasmtime cranelift fixtures 1000 10

CI stores raw JSONL, environment and resolved Cargo.lock. Wasmtime 36.0.23 LTS pinned; Winch vs Cranelift Speed, parallel-compilation and disk cache features not enabled. The harness was validated by CI; see ci-results.md. Rust version and transitive lock captured by CI, not yet committed. See https://docs.rs/crate/wasmtime/36.0.0/features and https://github.com/bytecodealliance/wasmtime/releases for relevant backend/configuration context.

## Local results, 2026-12-05

Node 22.16.0, AMD EPYC 9V74, Linux 6.18.64 x64. Six configurations completed with all checks passing. Local bench.mjs blob f94697a1092a5a0b58573b75d74de46bd2208d61.

| n | g | Initial load ms | Ready p50 ms | Ready p95 ms | Ready + first checks p95 ms | Loaded RSS delta MiB | Direct p50 ns | Dispatch p50 ns |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|10|1|1.126|0.092|0.205|0.261|0.75|6.0|22.5|
|100|1|9.389|0.089|0.125|0.177|5.25|6.9|22.8|
|100|10|1.541|0.148|0.190|0.292|1.50|5.9|21.5|
|1000|1|73.377|0.087|0.167|0.210|20.98|6.0|23.2|
|1000|10|12.469|0.188|0.235|0.283|5.95|5.9|21.2|
|1000|100|2.310|0.377|0.470|0.895|1.50|6.4|22.3|

Go 1.23.2, same local environment, native.py blob 28e8d0357d8f1aacc476063688d4ee97c64e4a8b, --quick --samples 5 --warmup 1:

| n | g | First build ms | No-op ms | Write + build p50 ms | Write + build max ms | Including process check p50 ms |
|---:|---:|---:|---:|---:|---:|---:|
|100|10|3169.806|31.960|127.042|179.532|128.125|
|1000|100|338.172|38.458|225.036|241.355|226.144|

First Go build includes toolchain/standard library cache effects. Five samples are too few for stable tail estimates. Wasm ready excludes fixture generation and native includes source file write; native process test is separately reported. Local summary, not local raw samples in Git. CI repeats the experiment and uploads raw data.

## Preliminary decision

Logical function identity and verification granularity should be independent of physical load/compile grouping. 1000 tiny functions grouped by 100 reduced initial load about 32x and loaded RSS delta substantially versus per-function modules, with ~2.8x higher ready p95 (still sub-ms in this microbenchmark). Grouping of ten is an interesting intermediate candidate, not an optimal constant. Dispatch introduces roughly 15–17 ns additional overhead in this V8 test; host-mediated boundary could dominate tiny functions. Benchmark direct Wasm-to-Wasm table/reference dispatch and internal loops before selecting ABI. Explicitly separate semantic identity/contract graph from physical codegen/layout and profile clustering decisions.

## Remaining follow-ups (initial gate passed; E003 can proceed)

- Done: CI for Winch/Cranelift and Rust controls, same-host comparisons within jobs; raw artifacts available.
- Done locally: simple interpreter, arithmetic body-size sweep and V8 guest-side table dispatch. Still needed: representative graph/data workloads, repeated fresh-process batches, Wasmtime guest-side table, reclamation and tuned multi-package/crate baseline.
- Treat codegen/ABI as provisional until comparisons complete. E003 corpus/harness can be prepared independently, but language design and claimed token savings require actual held-out model trials.
- Do not extrapolate tiny arithmetic results to real applications or verified correctness. Local runtime lacks full E001 snapshot guarantees, security, arbitrary code validation and concurrency; benchmark only.

## Review rerun (H1 / E002; PR #17)

Primary cross-engine comparison now uses explicitly eager V8 compilation; default lazy mode is a separate control. Both flags propagate to the fresh child processes in bench and dispatch. `readyMs` excludes checks in both cases; report first checks separately and `includingChecksMs` for complete measured edit/check phase. The original Wasmtime lock is recovered from CI 47462192691, verified against SHA-256 `fa179c2ea18adc14be686a4bc8c5fd4b52b9185747f5d4dd2f8ca5af819e7c95`, then built with `--locked`; The exact recovered lock is now committed (Git blob e0cb1db06117300c6de6611470b7d6733ce3935b); subsequent builds use `cargo build --locked`. Existing results documents are historical lazy-mode runs and do not support eager-mode magnitudes. Rerun completed: see results below. This is only a prerequisite correction; E000 will determine whether preparation is materially important.

### Corrected review evidence

[CI 47532728701](https://github.com/kaaburgh/anette/actions/runs/47532728701), source 349bee639e87de5594b492b962052c4f6095e64f. All three jobs succeeded. Raw samples and environment records are committed under `results/review-{native,engines,dispatch}/` as gzip-compressed JSONL/text, directly reconstructed from the CI evidence chunks. Decompress with `gzip -dc`. Engines job (same runner), ready p50 ms:

| n / group | V8 lazy | V8 eager | Winch | Cranelift |
|---|---:|---:|---:|---:|
| 10 / 1 | .035 | .077 | .219 | .233 |
| 100 / 1 | .051 | .050 | .222 | .232 |
| 100 / 10 | .090 | .149 | .652 | .782 |
| 1000 / 1 | .040 | .054 | .227 | .240 |
| 1000 / 10 | .102 | .167 | .645 | .785 |
| 1000 / 100 | .209 | .434 | 4.834 | 6.023 |

Eager V8 is still faster on these synthetic fixtures, but the prior lazy comparison overstated its advantage (at 1000/100, eager ready is 2.08× lazy). Native job (separate runner) at 1000/10: V8 eager .127 ms, lazy .108 ms, Rust 150.724 ms, Go 257.242 ms; at 1000/100: eager .578 ms, lazy .249 ms, Rust 135.605 ms, Go 252.009 ms. The two jobs must not be mixed for ratios. Native times write/build source; Wasm times use prebuilt bytes. This is a mechanism benchmark, not agent edit-loop evidence. No backend selection or more runtime work before E000/E003b. Earlier docs remain as explicitly historical lazy results.
