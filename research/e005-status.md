# E005 progress (2026-12-05)

Stacked on E004 PR #4 after successful sparse/dense benchmark. E005a: exact affine certificates, bounded i32 semantics, contract assumptions, internal proof/test evidence keyed by E004 artifacts, independent concrete interpreter and generation-checked publication. E005b: incremental candidate obligation sets derived from already published base; non-evicting evidence cache, no repeated global scan per test, full pending audit oracle. Added actual end-to-end toy stage/verify/test/publish benchmark for 100/1k/10k components with 100-component affected frontier. CI succeeded (26/26 E004+E005 tests). No general proof system, persistent trusted evidence, actual model certificates or validated executable lowering.

Next: E006 durable compare-and-swap publication, multi-agent recovery and isolation. E003 real model trials and E004 agent API evaluation remain unresolved; do not select syntax or claim token savings from static data.

## E005 evidence
CI [47498553901](https://github.com/kaaburgh/anette/actions/runs/47498553901), tested commit ed2ccb7e4e111274983ba875bd3b2c522c53565b, proof job 145607126153. Node 22.16.0, Intel Xeon Platinum 8573C. All 26 tests passed, including incremental/full pending differential audits. Results and raw samples uploaded.
 
100-component affected frontier; one changed proof, 100 real behavior tests; 5 warmups and 40 measured edits per configuration. Milliseconds:
 
| Components | Ready p50 | Ready p95 | Stage p50 | Frontier scan p50 | Full audit p50 | Proof p50 | Tests p50 | Publish p50 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|100|9.100|14.073|7.828|0.0725|0.0383|0.0412|0.881|0.0189|
|1000|9.946|12.237|8.052|0.0996|0.2779|0.0329|0.627|0.0235|
|10000|10.495|10.907|8.478|0.0883|2.7347|0.0375|0.631|0.0235|
 
Ready excludes full audit, independent assertion overhead and inference; in-memory publication, no native codegen. Stage dominates; full audit grows with graph size, while incremental obligation scan remains small. Single-node 200 samples: proof p50 11.8 us, p95 21.1 us; stage+proof+test p50 0.128 ms, p95 0.219 ms. Initial proof check across 10000 independent distinct programs took 118 ms in this job. Evidence only for restricted affine arithmetic. E006 should preserve fail-closed publication and generation semantics across processes and crashes; persist verified snapshots, not caller assertions.
