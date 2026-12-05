# E006a progress (2026-12-05)

Stacked on E005 PR #5, whose 26 tests and benchmark passed. Added conservative durable publication reference using SQLite WAL + DiskCAS, complete certificate/test replay, generation-checked cross-process CAS, immutable pins, rollback, and real process crash tests. CI pending. No stateful semantics or automatic merge yet, no incremental persistence, no trusted remote evidence or authorization. See experiments/e006/README.md.

Next: CI and timings; E006b disjoint-change rebase/conflict handling with proof/test replay; assess incremental durable evidence before production backend. E003 real-model trials and H4 agent API trials remain open.
First E006 CI 47498886272 ran 34 tests, 33 passed. The program was correctly rejected for violating a postcondition, but one assertion incorrectly searched the error message for the structured code; corrected to test e.code. Added explicit three-way disjoint rebase, overlap conflicts and re-verification tests. Rerun pending.

E006b CI [47498981414](https://github.com/kaaburgh/anette/actions/runs/47498981414) passed all 36 tests, including rebase. Full-replay mode 15 measured edits, p50 ms (100 / 1000 components): pin 10.864 / 101.233, prepare 12.830 / 115.023, SQL commit 0.452 / 0.911, total 24.653 / 217.579. Main bottleneck full replay, not SQL. E006c adds warm incremental preparation + verified one-entry warm pin, full replay on cold/restart, explicit full baseline, differential tests. CI passed (39/39 cumulative tests). No disk structural sharing, schema migration or external effects.

## E006c comparative CI evidence

[Run 47499171524](https://github.com/kaaburgh/anette/actions/runs/47499171524), commit 12f2e8f4edf660d1cf7c470fcbfb09f725213270. All 39 tests passed. AMD EPYC 7763, Node 22.16, three warmups and 15 measured edits; full vs incremental modes run on same runner.

| components | mode | pin p50 ms | prepare p50 ms | durable commit p50 ms | total p50 ms | total p95 ms |
|---:|---|---:|---:|---:|---:|---:|
|100|full|17.122|19.866|0.704|37.803|46.294|
|100|incremental|0.114|14.839|0.589|15.505|17.295|
|1000|full|154.541|176.865|0.969|335.749|351.525|
|1000|incremental|0.379|40.475|0.944|41.749|44.468|

Incremental modes had one replay, 18 warm pins and stages, no fallback. Full modes had 37 replays. 19 complete manifest blobs per trial, 762617 / 7612497 bytes. CI artifact contains raw samples. Warm incremental ~8x faster at 1000, still serializes/hashes/writes full manifest per change. Cold restart fully replays. Future persistent Merkle graph and durable trusted receipts remain important; do not treat current storage as asymptotically incremental. E006 initial transaction/concurrency gate met for pure fixed-topology programs. State schemas, OS/remote isolation and multi-agent identity remain follow-ups. Next: E007 connect verified affine implementations to actual executable Wasm, measure development vs release strategies; keep production backend tentative. E003 actual model trials remain pending.
